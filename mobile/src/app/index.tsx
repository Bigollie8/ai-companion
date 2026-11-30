import { Redirect } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Backdrop } from "../hud";
import { useConnection } from "../state/ConnectionProvider";
import { color } from "../theme/tokens";

export default function Index() {
  const { loading, conn } = useConnection();
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: color.ground }}>
        <Backdrop style={StyleSheet.absoluteFill} />
      </View>
    );
  }
  return <Redirect href={conn.status === "unpaired" || conn.status === "rejected" ? "/pair" : "/home"} />;
}
