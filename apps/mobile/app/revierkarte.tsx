import { Redirect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { RevierMapCard } from "../components/revier-map-card";
import { useSessionSnapshot } from "../lib/session";
import { useThemeColors } from "../lib/theme";

export default function RevierkarteScreen() {
  const { session, status } = useSessionSnapshot();
  const theme = useThemeColors();
  if (status === "loading") return null;
  if (status !== "authenticated" || !session) return <Redirect href="/login" />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <RevierMapCard
        key={session.membership.id}
        revierId={session.revier.id}
        name={session.revier.name}
        expanded
      />
    </SafeAreaView>
  );
}
