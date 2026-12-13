/**
 * Desktop layout helpers shared with the phone screens (safe on every platform).
 *
 * The desktop consoles (desktop/ConsoleStudentPC.tsx and ConsoleScribePC.tsx) wrap their tab
 * content in <DesktopShellProvider>. The tab screens are the same ones the phone uses
 * (StudentHomeView, StudentRequestsView, ScribeHomeView, ...), so every feature works the same on
 * both; they call `useInDesktopShell()` only to change layout:
 *   - skip their own full-page background (the desktop console already paints one), and
 *   - lay card lists out in columns with <DesktopGrid>.
 * On phones nothing here has any effect: the hooks return false / 1 and DesktopGrid renders its
 * children unchanged. The desktop screens themselves live in this folder and are loaded on web only
 * (see desktop/index.web.ts and its phone stub desktop/index.ts).
 */
import React, { createContext, useContext } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';

/** True while rendering inside a desktop console. Defaults to false (phone layout). */
const DesktopShellContext = createContext(false);

/** Whether the current screen is shown inside the desktop console. */
export const useInDesktopShell = () => useContext(DesktopShellContext);

/** Marks everything below it as being inside the desktop console. */
export function DesktopShellProvider({ children }: { children: React.ReactNode }) {
  return <DesktopShellContext.Provider value={true}>{children}</DesktopShellContext.Provider>;
}

// Space taken beside the content by the desktop console: sidebar (260) plus content padding (2 × 32).
const SHELL_CHROME_WIDTH = 324;
// Content narrower than this keeps a single column so cards never get cramped.
const TWO_COLUMN_MIN_CONTENT = 860;
// Horizontal space between columns.
const COLUMN_GAP = 18;

/**
 * Number of card columns the desktop console has room for: 2 on normal laptop/desktop screens,
 * 1 on narrow windows. Always 1 outside the desktop console.
 */
export function useDesktopColumns(): number {
  const inShell = useInDesktopShell();
  const { width } = useWindowDimensions();
  if (!inShell) return 1;
  return width - SHELL_CHROME_WIDTH >= TWO_COLUMN_MIN_CONTENT ? 2 : 1;
}

/** Width of one cell in a row of `columns` cells, leaving room for the gaps between them. */
const cellWidth = (columns: number) => `calc(${100 / columns}% - ${(COLUMN_GAP * (columns - 1)) / columns}px)` as any;

/**
 * One cell of a desktop grid. With a single column it renders its child unchanged; otherwise
 * it gives it an equal share of the row. Used directly by FlatLists with `numColumns`
 * (e.g. StudentRequestsView) and internally by DesktopGrid.
 */
export function DesktopCell({ columns, children }: { columns: number; children: React.ReactNode }) {
  if (columns < 2) return <>{children}</>;
  return <View style={{ width: cellWidth(columns) }}>{children}</View>;
}

/** FlatList `columnWrapperStyle` for a desktop grid row (undefined for one column). */
export const desktopRowStyle = (columns: number) => (columns > 1 ? { columnGap: COLUMN_GAP } : undefined);

/**
 * Lays its children out in columns inside the desktop console; on phones (or narrow windows)
 * it returns the children exactly as they are, so the phone layout is untouched.
 * Each child keeps its own bottom margin, which provides the spacing between rows.
 */
export function DesktopGrid({ children }: { children: React.ReactNode }) {
  const columns = useDesktopColumns();
  if (columns < 2) return <>{children}</>;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: COLUMN_GAP, alignItems: 'flex-start' }}>
      {React.Children.toArray(children).map((child, i) => (
        <DesktopCell key={(child as any)?.key ?? i} columns={columns}>
          {child}
        </DesktopCell>
      ))}
    </View>
  );
}

/** Web windows at least this wide get the desktop layout (portal consoles, landing, framed pages). */
export const DESKTOP_MIN_WIDTH = 768;

/**
 * The single "show the desktop layout?" decision: web only, window at least DESKTOP_MIN_WIDTH.
 * Phones and tablets running the app always get the phone layout.
 */
export function useIsDesktopWeb(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
}

/**
 * Column widths for framed pages: 'page' for lists and chat, 'form' for forms, 'narrow' for small
 * pages, 'auth' for sign-in / sign-up (the form beside a brand panel on wide windows).
 */
export type DesktopFrameWidth = 'page' | 'form' | 'narrow' | 'auth';

/** True while rendering inside a DesktopPageFrame (pages use it to hide phone-only chrome). */
export const DesktopFrameContext = createContext(false);
export const useInDesktopFrame = () => useContext(DesktopFrameContext);
