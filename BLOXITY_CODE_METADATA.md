# Bloxity integration metadata

Read by Boxity's SDK audit (docs.bloxity.io, "Build with the Boxity MCP").

canDie: true        # crashing out of a shift (stress 100%) is the death: Boxity's death screen gates the "Back to the Lobby" button
hasScore: true      # boards: best_shift, best_hard_shift, lifetime_cash, weekly_cash (declared in src/bloxity.js, submitted by the server)
badges: true        # Game Ribbons are declared / awarded by the game server (Airport-security-backend/src/boxity.ts)

notApplicable:
  - feature: gems / game store
    reason: Premium currency is never used in this game; everything is bought with in-game cash (project rule).
  - feature: hub games / Unity bridge
    reason: Not a hub game and not a Unity build.
