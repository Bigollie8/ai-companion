import { useEffect } from "react";
import { Platform } from "react-native";
import { useRootNavigationState, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";

/** Tapping an alert opens the Now page, whether the app was running or launched by the tap. */
export function useNotificationTap(): void {
  const router = useRouter();
  // The router only accepts navigation once the root navigator has mounted.
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (Platform.OS === "web" || !ready) return;
    let handled: string | null = null;
    // Only the response identifier is used; the notification content is never read.
    const open = (id: string) => {
      if (handled === id) return;
      handled = id;
      router.navigate("/home");
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.identifier));
    void Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        if (r) open(r.notification.request.identifier);
      })
      .catch(() => {});
    return () => sub.remove();
  }, [router, ready]);
}
