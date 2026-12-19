# AGENTS.md

Auspex is a Windows desktop app to prepare and run Vampire: Dark Ages campaigns.

## Never

- Send hidden names, hidden stats, notes or other secrets to the TV window, not even unrendered. It only receives `tvView.ts`.

## Code

- Code, comments and identifiers in English; interface in Spanish, with every string in `src/ui/strings.ts`.
- `src/core` is pure TypeScript, without Electron or React. The main process owns the state and both windows subscribe to it. Context isolation, no Node in the windows.
- Works offline, apart from YouTube.
- Both windows must look right at any size and shape. Use `rem` and container queries, not the sizes of one screen.
- Campaign files stay readable with clean diff.
- No differences in logic or screens between campaigns.

## Interface

- Excellent, calm and distinctive, Dark Medieval. Show less rather than more.
- One action for anything frequent, with a keyboard route. No confirmation dialogs: undo instead.

## Working

- Ask only when a decision is hard to change later. Otherwise take the simplest option and say which.
- After each stage, run the app, fix what looks wrong, stop, and say briefly what can be tried.
