#!/usr/bin/env node
/**
 * Free mobile builds: runs `eas build --local` on the Mac mini instead of Expo's build servers, so
 * builds don't count against the EAS plan's build quota. Signing still uses the credentials EAS
 * already stores for the app, and `eas submit` (not quota-limited) uploads the result.
 *
 * Generic: copy this file into any Expo app's scripts/ folder. It reads only app.json (slug),
 * eas.json (Android build type) and .easignore (what not to upload).
 *
 *   node scripts/local-build.mjs build  <ios|android> [--profile production] [--host macmini]
 *   node scripts/local-build.mjs submit <ios|android> [--path build/ios/x.ipa]  # newest by default
 *   node scripts/local-build.mjs ship   <ios|android> [--profile production]    # build, then submit
 *
 * Mac setup (one time): see docs/local-builds.md.
 */
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [cmd, platform, ...rest] = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 && rest[i + 1] ? rest[i + 1] : fallback;
};
const host = opt("host", process.env.MOBILE_BUILD_HOST || "macmini");
const profile = opt("profile", "production");

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const slug = readJson("app.json").expo?.slug ?? path.basename(root);
const eas = fs.existsSync(path.join(root, "eas.json")) ? readJson("eas.json") : {};
const remoteDir = `builds/${slug}`; // relative to the Mac user's home
const outDir = path.join(root, "build", platform ?? "");

function artifactExt() {
  if (platform === "ios") return ".ipa";
  const type = eas.build?.[profile]?.android?.buildType;
  return type === "apk" ? ".apk" : ".aab"; // EAS default for Android is an app bundle
}

// Non-interactive SSH on the Mac has a bare PATH, CocoaPods needs a UTF-8 locale, and the
// Homebrew JDK and Android SDK live in fixed places.
const remoteEnv = [
  "export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH",
  "LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8",
  "JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home",
  "ANDROID_HOME=/opt/homebrew/share/android-commandlinetools;",
].join(" ");

const preflight = {
  ios:
    `xcodebuild -version >/dev/null 2>&1 || { echo "Xcode is not installed or not selected on the Mac. See docs/local-builds.md."; exit 1; }; ` +
    `command -v pod >/dev/null && command -v fastlane >/dev/null || { echo "On the Mac: brew install cocoapods fastlane"; exit 1; }`,
  android:
    `[ -x "$JAVA_HOME/bin/java" ] || { echo "On the Mac: brew install openjdk@17"; exit 1; }; ` +
    `[ -d "$ANDROID_HOME" ] || { echo "On the Mac: brew install --cask android-commandlinetools"; exit 1; }; ` +
    `[ -d "$ANDROID_HOME/licenses" ] || { echo "Android SDK licenses not accepted on the Mac. See docs/local-builds.md."; exit 1; }`,
};

function ssh(script, { input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("ssh", [host, `${remoteEnv} ${script}`], {
      stdio: [input ? "pipe" : "inherit", "inherit", "inherit"],
    });
    if (input) input(child.stdin);
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ssh exited ${code}`))));
  });
}

function excludes() {
  const file = path.join(root, ".easignore");
  const lines = fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").split(/\r?\n/)
    : ["node_modules/", ".expo/", "/ios", "/android", ".env*"];
  const out = ["./build", "./.git"];
  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) continue;
    line = line.replace(/\/$/, "");
    out.push(line.startsWith("/") ? `.${line}` : line);
  }
  return out.flatMap((p) => ["--exclude", p]);
}

async function build() {
  console.log(`> checking ${host} for ${platform} tools`);
  await ssh(preflight[platform]);

  const src = `${remoteDir}/src-${platform}`; // per platform, so iOS and Android can build at once
  console.log(`> uploading ${slug} to ${host}:~/${src}`);
  await ssh(`rm -rf ${src} && mkdir -p ${src} ${remoteDir}/out && tar -xzf - -C ${src}`, {
    input: (stdin) => {
      const tar = spawn("tar", ["-czf", "-", ...excludes(), "-C", root, "."], {
        stdio: ["ignore", "pipe", "inherit"],
      });
      tar.stdout.pipe(stdin);
      tar.on("exit", (code) => code !== 0 && console.error(`tar exited ${code}`));
    },
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = `${slug}-${profile}-${stamp}${artifactExt()}`;
  console.log(`> building ${platform} on ${host} (profile ${profile}); this takes a while`);
  await ssh(
    `cd ${src} && npm ci --no-audit --no-fund && ` +
      `EAS_NO_VCS=1 EAS_PROJECT_ROOT="$PWD" npx --yes eas-cli@latest build --platform ${platform} --local ` +
      `--profile ${profile} --non-interactive --output "$HOME/${remoteDir}/out/${file}"`,
  );

  fs.mkdirSync(outDir, { recursive: true });
  const r = spawnSync("scp", [`${host}:${remoteDir}/out/${file}`, path.join(outDir, file)], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("copying the build back failed");
  console.log(`> built build/${platform}/${file}`);
  return path.join(outDir, file);
}

function newest() {
  const ext = platform === "ios" ? [".ipa"] : [".aab", ".apk"];
  const files = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => ext.includes(path.extname(f))) : [];
  if (!files.length) throw new Error(`nothing in build/${platform}; run \`build ${platform}\` first`);
  return path.join(outDir, files.sort().at(-1));
}

function submit(file) {
  console.log(`> submitting ${path.relative(root, file)} (${platform})`);
  const r = spawnSync(
    "npx",
    ["eas-cli@latest", "submit", "--platform", platform, "--profile", "production", "--path", file],
    { cwd: root, stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, EAS_NO_VCS: "1", EAS_PROJECT_ROOT: root } },
  );
  if (r.status !== 0) throw new Error("eas submit failed");
}

try {
  if (!["ios", "android"].includes(platform)) throw new Error("usage: local-build.mjs <build|submit|ship> <ios|android>");
  if (cmd === "build") await build();
  else if (cmd === "submit") submit(opt("path") ? path.resolve(opt("path")) : newest());
  else if (cmd === "ship") submit(await build());
  else throw new Error(`unknown command "${cmd}" (use build, submit or ship)`);
} catch (err) {
  console.error(`local-build: ${err.message}`);
  process.exit(1);
}
