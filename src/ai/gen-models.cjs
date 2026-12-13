'use strict';
// 0.19: the models Generate offers. A short, fixed list (the owner's choice): video = Seedance, Kling, MiniMax, Veo;
// pictures = GPT, Nano Banana, Seedream, Flux. Each model lists the services that can run it and that service's own
// name for it. Option lists come from the services' API pages (docs.magnific.com/api-reference/v2/models/...,
// docs.higgsfield.ai/docs/models/...), read 2026-12-13. "from" prices are Magnific credits read in a Magnific account
// on 2026-12-12; the exact price of a run is always asked from the service (dry run / estimate) before it starts.
// Start/end/reference limits: the v1 model pages (the v2 pages share one schema). Limits the docs do not state per model are marked "Unverified"; the service answers a clear error if a
// limit is lower, and that error is shown as is.
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const A6 = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], A3 = ['16:9', '9:16', '1:1'], A2 = ['16:9', '9:16'];

const V = (o) => ({ kind: 'video', counts: [1], sound: false, start: true, end: false, refs: { image: 0, video: 0, audio: 0 }, featured: false, tags: [], draft: null, ...o });
const P = (o) => ({ kind: 'image', durations: null, counts: [1, 2, 3, 4], sound: false, start: false, end: false, featured: false, tags: [], draft: null, ...o });

const MODELS = [
  // ---------- Seedance (ByteDance) ----------
  V({ id: 'seedance-2.5', family: 'Seedance', maker: 'ByteDance', name: 'Seedance 2.5', featured: true, tags: ['Sound', 'References', 'Start and end'], durations: range(4, 30), resolutions: ['720p', '480p', '1080p', '4K'], aspects: A6, sound: true, end: true, refs: { image: 30, video: 10, audio: 10 }, from: { magnific: 800, higgsfield: null }, time: 'About 1 min per second', draft: 'seedance-2.5-flash',
    mg: { slug: 'bytedance-seedance-pro-2.5', draftRes: 'Draft' }, hf: { route: 'seedance', v: '2.5' } }),
  V({ id: 'seedance-2.5-flash', family: 'Seedance', maker: 'ByteDance', name: 'Seedance 2.5 Flash', tags: ['Sound', 'Fast'], durations: range(4, 30), resolutions: ['720p', '480p'], aspects: A6, sound: true, end: true, refs: { image: 9, video: 3, audio: 3 } /* Unverified */, from: { magnific: 520 }, time: 'Faster', mg: { slug: 'bytedance-seedance-flash-2.5' } }),
  V({ id: 'seedance-2.0', family: 'Seedance', maker: 'ByteDance', name: 'Seedance 2.0', tags: ['Sound', 'References'], durations: range(4, 15), resolutions: ['720p', '480p', '1080p', '4K'], aspects: A6, sound: true, end: true, refs: { image: 9, video: 3, audio: 3 }, from: { magnific: 580, higgsfield: null }, draft: 'seedance-2.0-mini',
    mg: { slug: 'bytedance-seedance-pro-2.0' }, hf: { route: 'seedance', v: '2.0' } }),
  V({ id: 'seedance-2.0-fast', family: 'Seedance', maker: 'ByteDance', name: 'Seedance 2.0 Fast', tags: ['Sound', 'Fast'], durations: range(4, 15), resolutions: ['720p', '480p'], aspects: A6, sound: true, end: true, refs: { image: 9, video: 3, audio: 3 } /* Unverified */, from: { magnific: 480 }, mg: { slug: 'bytedance-seedance-fast-2.0' } }),
  V({ id: 'seedance-2.0-mini', family: 'Seedance', maker: 'ByteDance', name: 'Seedance 2.0 Mini', tags: ['Sound', 'Low cost'], durations: range(4, 15), resolutions: ['720p', '480p'], aspects: A6, sound: true, end: true, refs: { image: 9, video: 3, audio: 3 } /* Unverified */, from: { magnific: 280 }, mg: { slug: 'bytedance-seedance-mini-2.0' } }),
  // ---------- Kling ----------
  V({ id: 'kling-3.0', family: 'Kling', maker: 'Kuaishou', name: 'Kling 3.0', featured: true, tags: ['Sound', 'Start and end'], durations: range(3, 15), resolutions: ['720p', '1080p', '4K'], aspects: A3, sound: true, end: true, from: { magnific: 210, higgsfield: null }, mg: { slug: 'kling-30' }, hf: { route: 'kling3' } }),
  V({ id: 'kling-3.0-omni', family: 'Kling', maker: 'Kuaishou', name: 'Kling 3.0 Omni', tags: ['Sound', 'References', 'Start and end'], durations: range(3, 15), resolutions: ['720p', '1080p', '4K'], aspects: A3, sound: true, end: true, refs: { image: 4, video: 1, audio: 0 }, from: { magnific: 210, higgsfield: null }, mg: { slug: 'kling-omni3' }, hf: { route: 'klingO3' } }),
  V({ id: 'kling-3.0-turbo', family: 'Kling', maker: 'Kuaishou', name: 'Kling 3.0 Turbo', tags: ['Fast'], durations: range(3, 15), resolutions: ['720p', '1080p'], aspects: A3, from: { magnific: 630, higgsfield: null }, mg: { slug: 'kling-30-turbo' }, hf: { route: 'klingTurbo' } }),
  V({ id: 'kling-o1', family: 'Kling', maker: 'Kuaishou', name: 'Kling O1', tags: ['References', 'Start and end'], durations: range(3, 10), resolutions: ['720p', '1080p'], aspects: A3, end: true, refs: { image: 7, video: 0, audio: 0 }, from: { magnific: 225 }, mg: { slug: 'kling-omni1' } }),
  V({ id: 'kling-2.6', family: 'Kling', maker: 'Kuaishou', name: 'Kling 2.6', tags: ['Sound'], durations: [5, 10], resolutions: ['1080p'], aspects: A3, sound: true, from: { magnific: 225, higgsfield: null }, mg: { slug: 'kling-26' }, hf: { route: 'kling26' } }),
  V({ id: 'kling-2.5', family: 'Kling', maker: 'Kuaishou', name: 'Kling 2.5 Turbo', tags: ['Low cost'], durations: [5, 10], resolutions: ['720p', '1080p'], aspects: A3, from: { magnific: 140, higgsfield: null }, mg: { slug: 'kling-25' }, hf: { route: 'kling25' } }),
  // ---------- MiniMax ----------
  V({ id: 'minimax-h3', family: 'MiniMax', maker: 'MiniMax', name: 'MiniMax H3', featured: true, tags: ['References', 'Start and end'], durations: range(5, 15), resolutions: ['768p', '480p', '2K'], aspects: A6, end: true, refs: { image: 9, video: 3, audio: 3 }, from: { magnific: 375, higgsfield: null }, mg: { slug: 'minimax-video-3_0', draftRes: 'Draft' }, hf: { route: 'h3' } }),
  V({ id: 'minimax-h3-max', family: 'MiniMax', maker: 'MiniMax', name: 'MiniMax H3 Max', tags: ['References'], durations: range(5, 15), resolutions: ['768p', '480p'], aspects: A6, end: true, refs: { image: 9, video: 3, audio: 3 } /* Unverified */, from: { magnific: 250 }, mg: { slug: 'minimax-video-3_0-max' } }),
  V({ id: 'hailuo-2.3', family: 'MiniMax', maker: 'MiniMax', name: 'Hailuo 2.3', tags: [], durations: [6, 10], resolutions: ['768p', '1080p'], aspects: ['16:9'], end: true, from: { magnific: 150, higgsfield: null }, draft: 'hailuo-02', mg: { slug: 'minimax-video-2_3' }, hf: { route: 'hailuo' } }),
  V({ id: 'hailuo-2.3-fast', family: 'MiniMax', maker: 'MiniMax', name: 'Hailuo 2.3 Fast', tags: ['Fast'], durations: [6, 10], resolutions: ['768p', '1080p'], aspects: ['16:9'], end: true, from: { magnific: 150 }, mg: { slug: 'minimax-video-2_3-fast' } }),
  V({ id: 'hailuo-02', family: 'MiniMax', maker: 'MiniMax', name: 'Hailuo 02', tags: ['Low cost'], durations: [6], resolutions: ['768p', '512p', '1080p'], aspects: ['16:9'], end: true, from: { magnific: 60 }, mg: { slug: 'minimax-video-02' } }),
  // ---------- Veo (Google) ----------
  V({ id: 'veo-3.1', family: 'Veo', maker: 'Google', name: 'Veo 3.1', featured: true, tags: ['Sound', 'Start and end'], durations: [4, 6, 8], resolutions: ['720p', '1080p', '4K'], aspects: A2, sound: true, end: true, refs: { image: 3, video: 0, audio: 0 }, from: { magnific: 800 }, draft: 'veo-3.1-lite', mg: { slug: 'google-veo3_1' } }),
  V({ id: 'veo-3.1-fast', family: 'Veo', maker: 'Google', name: 'Veo 3.1 Fast', tags: ['Sound', 'Fast'], durations: [4, 6, 8], resolutions: ['720p', '1080p', '4K'], aspects: A2, sound: true, end: true, refs: { image: 3, video: 0, audio: 0 }, from: { magnific: 400 }, mg: { slug: 'google-veo3_1-fast' } }),
  V({ id: 'veo-3.1-lite', family: 'Veo', maker: 'Google', name: 'Veo 3.1 Lite', tags: ['Sound', 'Low cost'], durations: [4, 6, 8], resolutions: ['720p', '1080p'], aspects: A2, sound: true, from: { magnific: 160 }, mg: { slug: 'google-veo3_1-lite' } }),

  // ---------- Pictures ----------
  P({ id: 'gpt-2', family: 'GPT', maker: 'OpenAI', name: 'GPT Image 2', tags: ['Text in pictures'], resolutions: ['1k', '2k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 15 }, mg: { slug: 'gpt-2' } }),
  P({ id: 'gpt-2.5', family: 'GPT', maker: 'OpenAI', name: 'GPT Image 2.5', featured: true, tags: ['Text in pictures'], resolutions: ['1k', '2k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 15 }, mg: { slug: 'gpt-2-mini' } }),
  P({ id: 'nano-banana', family: 'Nano Banana', maker: 'Google', name: 'Nano Banana', tags: ['Edits'], resolutions: ['1k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 50 }, mg: { slug: 'imagen-nano-banana', noRes: true } }),
  P({ id: 'nano-banana-pro', family: 'Nano Banana', maker: 'Google', name: 'Nano Banana Pro', featured: true, tags: ['Edits', '4K'], resolutions: ['1k', '2k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 75 }, draft: 'nano-banana-2', mg: { slug: 'imagen-nano-banana-2' } }),
  P({ id: 'nano-banana-2', family: 'Nano Banana', maker: 'Google', name: 'Nano Banana 2', tags: ['Edits'], resolutions: ['1k', '2k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 75 }, mg: { slug: 'imagen-nano-banana-2-flash' } }),
  P({ id: 'nano-banana-2.1', family: 'Nano Banana', maker: 'Google', name: 'Nano Banana 2.1', tags: ['Edits'], resolutions: ['1k', '2k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 50 }, mg: { slug: 'imagen-nano-banana-2-1' } }),
  P({ id: 'seedream-5.5', family: 'Seedream', maker: 'ByteDance', name: 'Seedream 5.5', featured: true, tags: [], resolutions: ['2k', '1k', '1.5k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 25 }, mg: { slug: 'seedream-5-5' } }),
  P({ id: 'seedream-5-pro', family: 'Seedream', maker: 'ByteDance', name: 'Seedream 5 Pro', tags: [], resolutions: ['2k', '1.5k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 95 }, mg: { slug: 'seedream-5-pro' } }),
  P({ id: 'seedream-5-lite', family: 'Seedream', maker: 'ByteDance', name: 'Seedream 5 Lite', tags: ['4K'], resolutions: ['2k', '3k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 50 }, mg: { slug: 'seedream-5-lite' } }),
  P({ id: 'seedream-4.5', family: 'Seedream', maker: 'ByteDance', name: 'Seedream 4.5', tags: ['4K'], resolutions: ['2k', '4k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '21:9'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 50 }, mg: { slug: 'seedream-4-5' } }),
  P({ id: 'flux-2-pro', family: 'Flux', maker: 'Black Forest Labs', name: 'Flux.2 Pro', featured: true, tags: [], resolutions: ['1k', '2k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: 50 }, draft: 'flux-2-klein', mg: { slug: 'flux-2' } }),
  P({ id: 'flux-2-flex', family: 'Flux', maker: 'Black Forest Labs', name: 'Flux.2 Flex', tags: [], resolutions: ['1k', '2k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: null }, mg: { slug: 'flux-2-flex' } }),
  P({ id: 'flux-2-klein', family: 'Flux', maker: 'Black Forest Labs', name: 'Flux.2 Klein', tags: ['Low cost'], resolutions: ['1k', '2k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5'], refs: { image: 6, video: 0, audio: 0 }, from: { magnific: null }, mg: { slug: 'flux-2-klein' } }),
  P({ id: 'flux-kontext', family: 'Flux', maker: 'Black Forest Labs', name: 'Flux Kontext Pro', tags: ['Edits'], resolutions: ['1k'], aspects: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5'], refs: { image: 4, video: 0, audio: 0 }, from: { magnific: null }, mg: { slug: 'flux-kontext', noRes: true } })
];
for (const m of MODELS) {
  m.via = [...(m.mg ? ['magnific'] : []), ...(m.hf ? ['higgsfield'] : [])];
  m.from = { magnific: null, higgsfield: null, ...(m.from || {}) };
  if (m.kind === 'image') m.refs = m.refs || { image: 0, video: 0, audio: 0 };
}
const DEFAULTS = { image: 'nano-banana-pro', video: 'seedance-2.5' };
const byId = id => MODELS.find(m => m.id === id);
// What the window gets: no service routing details.
const forWindow = () => MODELS.map(({ mg, hf, ...m }) => ({ ...m, refs: { ...m.refs }, from: { ...m.from }, via: [...m.via] }));
module.exports = { MODELS, DEFAULTS, byId, forWindow };
