// What a shift zone tells players about its head count: the strip on the zone's plaque, the
// highlighted notice while you stand in it and the line on the clocking-in screen. It follows the
// real number of players in the zone, never the zone's name, so a SQUAD zone with one player in
// it warns just like SOLO does. There is no bot and no helper: fewer players = harder, lower pay.
import { TEAM } from '../config.js'

const pct = (n) => Math.round((TEAM.pay[Math.max(1, Math.min(TEAM.max, n)) - 1] - 1) * 100)
export const payBonus = pct

// kind: 'warn' (amber) | 'good' (green). strip = plaque, title + text = the HUD notice.
export function crewNotice(def, count) {
  const max = def.max
  const min = def.min ?? 1
  const best = pct(max)
  if (max === 1) {
    return {
      kind: 'warn',
      strip: 'HARDER · NO BACKUP',
      title: "YOU'RE WORKING ALONE",
      text: `Every post is yours and nobody covers for you. Lowest pay. A crew of ${TEAM.max} earns +${pct(TEAM.max)}% each.`,
    }
  }
  if (count >= max) {
    return { kind: 'good', strip: `FULL CREW · +${best}% PAY`, title: 'FULL CREW', text: `Every post is covered. Best pay: +${best}% each.` }
  }
  // DUO / SQUAD / HARD do not start until every slot is filled: they wait for players.
  if (min > 1 && count < min) {
    const more = min - count
    if (count === 0) return { kind: 'good', strip: `STARTS WHEN FULL · +${best}% PAY`, title: '', text: '' }
    return {
      kind: 'warn',
      strip: `WAITING FOR ${more} MORE`,
      title: `WAITING FOR PLAYERS: ${count}/${max}`,
      text: `This shift starts when all ${max} slots are filled (${more} more). Want to play alone? Use the SOLO zone.`,
    }
  }
  if (count === 0) return { kind: 'good', strip: `${max === TEAM.max ? 'BEST PAY' : 'BRING A FRIEND'} · UP TO +${best}%`, title: '', text: '' }
  if (count === 1) {
    return {
      kind: 'warn',
      strip: `SHORT-STAFFED · 1/${max}`,
      title: "YOU'RE WORKING ALONE",
      text: `Nobody else is in this zone: every post is yours, no backup, lowest pay. A full crew earns +${best}% each.`,
    }
  }
  return {
    kind: 'warn',
    strip: `SHORT-STAFFED · ${count}/${max}`,
    title: `SHORT-STAFFED: ${count}/${max}`,
    text: `Unmanned posts are yours to cover. Pay is +${pct(count)}% each now, +${best}% with a full crew.`,
  }
}

// The line on the clocking-in screen and the shift banner.
export function crewLine(size) {
  if (size <= 1) return { kind: 'warn', text: 'SOLO SHIFT · NO BACKUP' }
  if (size >= TEAM.max) return { kind: 'good', text: `FULL CREW OF ${size} · +${pct(size)}% PAY` }
  return { kind: 'warn', text: `CREW OF ${size} · SHORT-STAFFED · +${pct(size)}% PAY` }
}
