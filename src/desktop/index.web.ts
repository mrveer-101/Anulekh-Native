/**
 * Desktop screens — WEB build entry point.
 *
 * Routes import desktop screens only from `@/desktop`. On web, Metro resolves that to this file and
 * the real desktop components load. On Android / iOS it resolves to index.ts, which has empty
 * stand-ins, so none of the desktop code is bundled into the phone apps.
 *
 * Decide when to show them with `useIsDesktopWeb()` from `@/desktop/layout`.
 */
export { default as LandingPC } from './LandingPC';
export { default as ConsoleStudentPC } from './ConsoleStudentPC';
export { default as ConsoleScribePC } from './ConsoleScribePC';
export { DesktopPageFrame } from './DesktopPageFrame';
