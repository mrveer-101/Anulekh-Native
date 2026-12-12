/**
 * alertBox — drop-in replacement for React Native's `Alert.alert` that also works on the web.
 *
 * `Alert.alert` does nothing in a browser, so on the website error messages never appeared and
 * "Are you sure?" confirmations (delete, withdraw, ...) could not be answered. alertBox keeps the
 * same arguments and:
 *   - Android / iOS: calls the normal system `Alert.alert` (unchanged behaviour);
 *   - web: shows the app's in-app alert dialog (core/inAppAlert → components/common/InAppAlertBlock,
 *     mounted once in app/_layout.tsx). Tapping a button closes the dialog, then runs its onPress.
 */
import { Alert, AlertButton, AlertOptions, Platform } from 'react-native';
import { showInAppAlert } from '@/core/inAppAlert';

/** Same signature as `Alert.alert(title, message?, buttons?, options?)`. */
export function alertBox(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions): void {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons, options);
    return;
  }
  showInAppAlert(
    title,
    message,
    buttons?.map((b) => ({
      text: b.text,
      style: b.style,
      onPress: b.onPress ? () => b.onPress!() : undefined,
    }))
  );
}

export default alertBox;
