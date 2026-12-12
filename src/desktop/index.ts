/**
 * Desktop screens — PHONE build entry point (Android / iOS).
 *
 * The desktop layout is web-only (see `useIsDesktopWeb()` in desktop/layout.tsx), so the phone
 * apps never render these. This file gives them empty stand-ins with the same types; the web build
 * uses index.web.ts instead. The `import type` lines are erased at build time, so the desktop
 * component files are never bundled into the phone apps.
 */
import React from 'react';
import type LandingPCComponent from './LandingPC';
import type ConsoleStudentPCComponent from './ConsoleStudentPC';
import type ConsoleScribePCComponent from './ConsoleScribePC';
import type { DesktopPageFrame as DesktopPageFrameComponent } from './DesktopPageFrame';

/** Never shown on phones. */
export const LandingPC = (() => null) as unknown as typeof LandingPCComponent;
/** Never shown on phones. */
export const ConsoleStudentPC = (() => null) as unknown as typeof ConsoleStudentPCComponent;
/** Never shown on phones. */
export const ConsoleScribePC = (() => null) as unknown as typeof ConsoleScribePCComponent;

/** Phones: pages are not framed — render them unchanged. */
export const DesktopPageFrame = (({ children }: { children: React.ReactNode }) =>
  React.createElement(React.Fragment, null, children)) as unknown as typeof DesktopPageFrameComponent;
