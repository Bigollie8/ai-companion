import { PixelRatio, useWindowDimensions } from "react-native";
import { isDual, resolveLayout, type Rect } from "./geometry";

/** Fold state from window size alone (wide-window rule); there is no native fold module on iOS. */
export function useFold(): { dual: boolean; panes: Rect[]; hinge: Rect | null } {
  const { width, height } = useWindowDimensions();
  const layout = resolveLayout({ window: { width, height }, pixelRatio: PixelRatio.get(), override: "auto" });
  return { dual: isDual(layout), panes: layout.panes, hinge: layout.hinge };
}
