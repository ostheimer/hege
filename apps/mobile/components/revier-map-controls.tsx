import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "../lib/theme";

export function MapAction({
  label,
  icon,
  onPress,
  showLabel = false,
  expanded,
}: {
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
  showLabel?: boolean;
  expanded?: boolean;
}) {
  const theme = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor:
            pressed || expanded ? theme.accentSoft : "transparent",
        },
      ]}
    >
      <Ionicons name={icon} size={showLabel ? 20 : 25} color={theme.ink} />
      {showLabel && (
        <Text style={{ color: theme.ink, fontWeight: "600" }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function MapControls({
  onZoom,
  onReset,
}: {
  onZoom: (factor: 0.5 | 2) => void;
  onReset: () => void;
}) {
  return (
    <View style={styles.toolbar}>
      <MapAction label="Herauszoomen" icon="remove" onPress={() => onZoom(2)} />
      <MapAction
        label="Übersicht"
        icon="scan-outline"
        showLabel
        onPress={onReset}
      />
      <MapAction label="Hineinzoomen" icon="add" onPress={() => onZoom(0.5)} />
    </View>
  );
}

const styles = StyleSheet.create({
  action: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
});
