import { describe, expect, it } from 'vitest';
import { FORECAST_SAMPLES, forecast } from '../src/sim/forecast.ts';
import { createGame } from '../src/sim/loop.ts';
import { planView } from '../src/web/views.ts';
import { emptyDraft } from '../src/web/ui.ts';
import { findAll } from '../src/web/kit/h.ts';
import { aNewGame, fullNight, plan, setNeed } from './steps.ts';

const noop = () => {};

describe('Feature: Night forecast', () => {
  it('Scenario: The forecast never touches the real game', () => {
    const game = aNewGame({ seed: 7, suspicion: 50 });
    fullNight(game, plan({ golem: 'coverJob' }));
    const before = JSON.stringify(game);
    forecast(game, plan({ count: 'socialise', wolfman: 'coverJob' }));
    expect(JSON.stringify(game)).toBe(before);
  });

  it('Scenario: The forecast is deterministic and sampled', () => {
    const game = aNewGame({ seed: 7, suspicion: 50 });
    const p = plan({ count: 'socialise', golem: 'coverJob' });
    const a = forecast(game, p);
    expect(a.samples).toBe(FORECAST_SAMPLES);
    expect(forecast(game, p)).toEqual(a);
  });

  it('Scenario: It reports a Suspicion range and the main risks', () => {
    const f = forecast(aNewGame({ seed: 7, suspicion: 50 }), plan({ golem: 'coverJob', wolfman: 'coverJob' }));
    expect(f.suspicion.low).toBeLessThanOrEqual(f.suspicion.likely);
    expect(f.suspicion.likely).toBeLessThanOrEqual(f.suspicion.high);
    expect(Object.keys(f.chance).toSorted()).toEqual(['breakage', 'failedShift', 'hunter', 'lost', 'mob', 'moveOut']);
    expect(f.chance.failedShift).toBeGreaterThan(0);
  });

  it('Scenario: It responds to the plan', () => {
    const game = aNewGame({ seed: 7, suspicion: 50 });
    const inn = forecast(game, plan({ count: 'socialise', wolfman: 'socialise', golem: 'socialise' }));
    const work = forecast(game, plan({ count: 'coverJob', wolfman: 'coverJob', golem: 'coverJob' }));
    expect(inn.suspicion.likely).toBeGreaterThan(work.suspicion.likely);
  });

  it('Scenario: It warns of needs going critical', () => {
    const game = aNewGame({ seed: 7, suspicion: 50 });
    setNeed(game, 'wolfman', 'social', 21);
    expect(forecast(game, plan({ wolfman: 'sleep' })).critical['wolfman']).toContain('social');
  });

  it('Scenario: On harsh it is rough', () => {
    const f = forecast(createGame({ seed: 7, difficulty: 'harsh' }), plan({ golem: 'coverJob' }));
    expect(f.coarse).toBe(true);
    for (const v of Object.values(f.suspicion)) expect(v % 10).toBe(0);
  });

  it('Scenario: It is quick', () => {
    const game = aNewGame({ seed: 7, suspicion: 50 });
    const t0 = performance.now();
    forecast(game, plan({ count: 'socialise', golem: 'coverJob' }));
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it('Scenario: The plan shows it and the player can turn it off', () => {
    const game = aNewGame({ seed: 7, suspicion: 50 });
    const draft = emptyDraft(game);
    const f = forecast(game, plan({ golem: 'coverJob' }));
    const shown = planView(game, draft, { onChange: noop, onRun: noop, onNewRun: noop }, { forecast: f });
    const box = findAll(shown, (n) => n.props['aria-label'] === 'Forecast');
    expect(box).toHaveLength(1);
    expect(box[0]!.props['aria-live']).toBe('polite');
    const hidden = planView(game, draft, { onChange: noop, onRun: noop, onNewRun: noop }, { forecast: null });
    expect(findAll(hidden, (n) => n.props['aria-label'] === 'Forecast')).toHaveLength(0);
  });
});
