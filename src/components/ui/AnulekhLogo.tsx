/**
 * The Anulekh logo, shown exactly as designed — use this everywhere instead of wrapping the image
 * in another white box.
 *
 * `assets/images/Anulekh_Logo.png` is already a finished app-icon badge: a white rounded square with
 * its own soft shadow, centred in a 1024 px canvas with a transparent margin (the badge spans about
 * 87.5 % of the canvas). Putting it inside a second white rounded box gave a "two layers" look.
 *
 * `size` is the size of the visible badge: the component takes exactly `size` × `size` in the layout
 * (so it can replace an old box of that size), and the image is drawn slightly larger and centred so
 * its transparent margin spills outside. Margins passed in `style` apply to that `size` box.
 */
import React from 'react';
import { Image, StyleProp, View, ViewStyle } from 'react-native';

/** Canvas size relative to the visible badge (1024 / 896). */
const CANVAS_SCALE = 1024 / 896;

export interface AnulekhLogoProps {
  /** Visible badge size in points. */
  size: number;
  /** Extra style for the `size` box (margins, alignment, ...). */
  style?: StyleProp<ViewStyle>;
  /** Screen-reader label; pass `null` for decorative copies next to the "Anulekh" wordmark. */
  accessibilityLabel?: string | null;
}

export function AnulekhLogo({ size, style, accessibilityLabel = 'Anulekh logo' }: AnulekhLogoProps) {
  const drawn = Math.round(size * CANVAS_SCALE);
  const offset = (size - drawn) / 2; // negative: the canvas spills evenly past the box
  const decorative = accessibilityLabel === null;
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : accessibilityLabel}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    >
      <Image
        source={require('@/assets/images/Anulekh_Logo.png')}
        style={{ position: 'absolute', width: drawn, height: drawn, left: offset, top: offset }}
        resizeMode="contain"
      />
    </View>
  );
}

export default AnulekhLogo;
