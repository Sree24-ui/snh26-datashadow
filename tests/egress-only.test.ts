import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A check instead of a note: nothing in src/ except egress.ts may touch the network.
const NET = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|new\s+EventSource|new\s+Image\s*\(|importScripts|RTCPeerConnection/;
describe('single egress point', () => {
  it('only src/egress.ts uses a network API', () => {
    const offenders = readdirSync('src', { recursive: true }).map(String)
      .filter((f) => /\.(ts|html)$/.test(f) && f !== 'egress.ts')
      .filter((f) => NET.test(readFileSync(join('src', f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
    expect(offenders).toEqual([]);
  });
});
