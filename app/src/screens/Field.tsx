import React, { forwardRef } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";
import { c, font, type Lang } from "../theme";

// White box on teal; orange border while typing. Never shows the browser outline on web.
export const Field = forwardRef<TextInput, TextInputProps & { label: string; hint?: string; lang: Lang; focused: boolean }>(
  function Field({ label, hint, lang, focused, style, ...rest }, ref) {
    return (
      <View style={{ marginTop: 16 }}>
        <Text style={{ color: c.tealPale, fontSize: 13, marginBottom: 6, fontFamily: font(lang, 700) }}>{label}</Text>
        <TextInput ref={ref} placeholderTextColor={c.muted} {...rest}
          style={[{ height: 52, borderRadius: 12, backgroundColor: c.white, borderWidth: 2, borderColor: focused ? c.orange : c.white, paddingHorizontal: 14, fontSize: 18, color: c.ink, fontFamily: font("en", 700), outlineWidth: 0 }, style]} />
        {hint ? <Text style={{ color: c.tealTint, fontSize: 12, marginTop: 6, fontFamily: font(lang) }}>{hint}</Text> : null}
      </View>
    );
  });
