import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { closePool, getPool } from '../src/db/pool.js';
import { app, resetDatabase, adminAgent, judgeAgent, setupCompetition, fillSheet } from './helpers.js';

let admin;
beforeAll(async () => {
  await resetDatabase();
  admin = await adminAgent();
});
afterAll(async () => { await closePool(); });

// Scores used in several tests. Per judge: { contestant: { criterion: value } }
const S = {
  1: { P1: { A: 40, B: 30 }, P2: { A: 35, B: 40 }, P3: { A: 20, B: 25 } },
  2: { P1: { A: 45, B: 35 }, P2: { A: 30, B: 35 }, P3: { A: 25, B: 20 } },
  3: { P1: { A: 38, B: 32 }, P2: { A: 40, B: 45 }, P3: { A: 30, B: 30 } },
};

describe('platform', () => {
  it('reports health with database connectivity', async () => {
    const r = await request(app).get('/api/health').expect(200);
    expect(r.body).toMatchObject({ status: 'ok', database: 'ok' });
  });
  it('returns 404 JSON for unknown API routes', async () => {
    const r = await request(app).get('/api/nope').expect(404);
    expect(r.body.error).toMatch(/not found/);
  });
  it('protects admin routes', async () => {
    await request(app).get('/api/competitions').expect(401);
    await request(app).get('/api/judge/sheet').expect(401);
  });
  it('rejects wrong admin credentials', async () => {
    await request(app).post('/api/auth/admin/login').send({ username: 'admin-test', password: 'wrong' }).expect(401);
  });
  it('rejects cross-origin state-changing requests', async () => {
    await admin.post('/api/competitions').set('Origin', 'https://evil.example').send({ name: 'x', entryType: 'group' }).expect(403);
  });
  it('rejects non-JSON state-changing requests', async () => {
    await admin.post('/api/competitions').type('form').send('name=x&entryType=group').expect(415);
  });
});

describe('competition configuration', () => {
  it('starts with an empty competition list (nothing preloaded)', async () => {
    const r = await admin.get('/api/competitions').expect(200);
    expect(r.body).toEqual([]);
  });

  it('creates competitions with independent criteria and judge counts', async () => {
    const a = (await admin.post('/api/competitions').send({ name: 'Comp A', entryType: 'individual' }).expect(201)).body;
    const b = (await admin.post('/api/competitions').send({ name: 'Comp B', entryType: 'group', category: 'Music' }).expect(201)).body;
    expect(a.judgeCount).toBe(0);
    expect(a.criteria).toEqual([]);
    await admin.post(`/api/competitions/${a.id}/criteria`).send({ name: 'Voice', maxScore: 60, weight: 60 }).expect(201);
    await admin.post(`/api/competitions/${a.id}/criteria`).send({ name: 'Stage', maxScore: 40, weight: 40 }).expect(201);
    await admin.post(`/api/competitions/${b.id}/criteria`).send({ name: 'Harmony', maxScore: 10 }).expect(201);
    await admin.put(`/api/competitions/${a.id}/judges`).send({ count: 5 }).expect(200);
    await admin.put(`/api/competitions/${b.id}/judges`).send({ count: 2 }).expect(200);
    const A = (await admin.get(`/api/competitions/${a.id}`)).body;
    const B = (await admin.get(`/api/competitions/${b.id}`)).body;
    expect(A.criteria.map((c) => c.code)).toEqual(['C1', 'C2']);
    expect(B.criteria.map((c) => c.code)).toEqual(['C1']);
    expect(A.judges.map((j) => j.number)).toEqual([1, 2, 3, 4, 5]);
    expect(B.judges).toHaveLength(2);
    expect(B.entryType).toBe('group');

    // cross-competition isolation: B's criterion cannot be edited through A
    await admin.patch(`/api/competitions/${a.id}/criteria/${B.criteria[0].id}`).send({ name: 'hack' }).expect(404);
    await admin.delete(`/api/competitions/${a.id}/criteria/${B.criteria[0].id}`).expect(404);
    // formula variables are scoped per competition
    const v = (await admin.post(`/api/competitions/${b.id}/formula/validate`).send({ formula: 'J5 + C2_AVG' })).body;
    expect(v.valid).toBe(false);
    expect(v.errors).toHaveLength(2);
  });

  it('never reuses criterion codes', async () => {
    const c = (await admin.post('/api/competitions').send({ name: 'Codes', entryType: 'individual' })).body;
    await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'X', maxScore: 10 });
    let r = await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'Y', maxScore: 10 });
    const y = r.body.criteria.find((x) => x.code === 'C2');
    await admin.delete(`/api/competitions/${c.id}/criteria/${y.id}`).expect(200);
    r = await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'Z', maxScore: 10 });
    expect(r.body.criteria.map((x) => x.code)).toEqual(['C1', 'C3']);
  });

  it('validates criterion input', async () => {
    const c = (await admin.post('/api/competitions').send({ name: 'Val', entryType: 'individual' })).body;
    await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: '', maxScore: 10 }).expect(400);
    await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'X', maxScore: 0 }).expect(400);
    await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'X', maxScore: 10, weight: 120 }).expect(400);
    await admin.put(`/api/competitions/${c.id}/judges`).send({ count: 0 }).expect(400);
  });

  it('rejects invalid and malicious formulas and never executes them', async () => {
    const { comp } = await setupCompetition(admin, { name: 'Formula', open: false });
    const attacks = [
      'process.exit(1)', 'require("fs")', 'constructor.constructor("return process")()', 'J1; DROP TABLE scores',
      "J1 + '1'", '__proto__', 'J1 +', '(J1', 'J9', 'this', 'globalThis', '1 = 1', 'J1 ** 2',
    ];
    for (const f of attacks) {
      const r = await admin.put(`/api/competitions/${comp.id}/formula`).send({ formula: f });
      expect(r.status, f).toBe(400);
    }
    const after = (await admin.get(`/api/competitions/${comp.id}`)).body;
    expect(after.formula).toBe('avg(J1, J2, J3)');
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
  });

  it('blocks opening until the configuration is valid', async () => {
    const c = (await admin.post('/api/competitions').send({ name: 'Incomplete', entryType: 'individual' })).body;
    const r = await admin.post(`/api/competitions/${c.id}/open`).send({}).expect(409);
    expect(r.body.details).toEqual(expect.arrayContaining([
      'Add at least one judging criterion.', 'Set the number of judges (at least 1).', 'Add at least one contestant.', 'Configure the scoring formula.',
    ]));
    const readiness = (await admin.get(`/api/competitions/${c.id}/validation`)).body;
    expect(readiness.ready).toBe(false);
  });

  it('warns (but does not block) when allocations do not total 100%', async () => {
    const { comp } = await setupCompetition(admin, {
      name: 'Weights', open: false,
      criteria: [{ name: 'A', maxScore: 50, weight: 30 }, { name: 'B', maxScore: 50, weight: 30 }],
    });
    expect(comp.readiness.ready).toBe(true);
    expect(comp.readiness.warnings.join(' ')).toMatch(/total 60%/);
  });
});

describe('judging, locking and tallying', () => {
  let comp; let codes;
  beforeAll(async () => {
    ({ comp, codes } = await setupCompetition(admin, { name: 'Speech' }));
  });

  it('judge signs in with access code and sees a dynamic sheet', async () => {
    const j = await judgeAgent(codes[1]);
    const sheet = (await j.get('/api/judge/sheet').expect(200)).body;
    expect(sheet.criteria.map((c) => [c.name, c.maxScore])).toEqual([['A', 50], ['B', 50]]);
    expect(sheet.contestants.map((c) => c.name)).toEqual(['P1', 'P2', 'P3']);
    expect(sheet.judge.number).toBe(1);
    // judge cannot reach admin routes
    await j.get('/api/competitions').expect(401);
  });

  it('rejects invalid access codes and out-of-range scores', async () => {
    await request(app).post('/api/auth/judge/login').send({ code: 'AAAA-AAAA' }).expect(401);
    const j = await judgeAgent(codes[1]);
    const sheet = (await j.get('/api/judge/sheet')).body;
    const base = { contestantId: sheet.contestants[0].id, criterionId: sheet.criteria[0].id };
    await j.put('/api/judge/scores').send({ entries: [{ ...base, value: 51 }] }).expect(400);
    await j.put('/api/judge/scores').send({ entries: [{ ...base, value: -1 }] }).expect(400);
    await j.put('/api/judge/scores').send({ entries: [{ ...base, value: 'abc' }] }).expect(400);
    await j.put('/api/judge/scores').send({ entries: [{ ...base, value: 10.12345 }] }).expect(400);
    // cannot score another competition's contestant
    const other = await setupCompetition(admin, { name: 'Other' });
    await j.put('/api/judge/scores').send({ entries: [{ contestantId: other.comp.contestants[0].id, criterionId: base.criterionId, value: 1 }] }).expect(400);
  });

  it('rejects incomplete submissions', async () => {
    const j = await judgeAgent(codes[1]);
    const sheet = (await j.get('/api/judge/sheet')).body;
    await j.put('/api/judge/scores').send({ entries: [{ contestantId: sheet.contestants[0].id, criterionId: sheet.criteria[0].id, value: 10 }] }).expect(200);
    const r = await j.post('/api/judge/submit').send({}).expect(409);
    expect(r.body.error).toMatch(/1 of 6/);
  });

  it('locks configuration on first submission; admin can unlock (audited)', async () => {
    await fillSheet(codes[1], S[1]);
    const c = (await admin.get(`/api/competitions/${comp.id}`)).body;
    expect(c.configLocked).toBe(true);
    await admin.put(`/api/competitions/${comp.id}/formula`).send({ formula: 'J1' }).expect(409);
    await admin.post(`/api/competitions/${comp.id}/criteria`).send({ name: 'New', maxScore: 5 }).expect(409);
    await admin.put(`/api/competitions/${comp.id}/judges`).send({ count: 4 }).expect(409);
    // submitted sheet is read-only for the judge
    const j = await judgeAgent(codes[1]);
    const sheet = (await j.get('/api/judge/sheet')).body;
    expect(sheet.judge.submitted).toBe(true);
    await j.put('/api/judge/scores').send({ entries: [{ contestantId: sheet.contestants[0].id, criterionId: sheet.criteria[0].id, value: 1 }] }).expect(409);

    await admin.post(`/api/competitions/${comp.id}/unlock`).send({}).expect(400);
    await admin.post(`/api/competitions/${comp.id}/unlock`).send({ confirm: true }).expect(200);
    const audit = (await admin.get(`/api/competitions/${comp.id}/audit`)).body;
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['config.unlocked', 'sheet.submitted']));
  });

  it('calculates provisional results from submitted sheets only', async () => {
    // Judge 2 has a draft only (not submitted) – must be ignored.
    await fillSheet(codes[2], S[2], { submit: false });
    const t = (await admin.get(`/api/competitions/${comp.id}/tally`)).body;
    expect(t.provisional).toBe(true);
    expect(t.submittedCount).toBe(1);
    const byName = Object.fromEntries(t.rows.map((r) => [r.name, r]));
    expect(byName.P1.score).toBe(70);
    expect(byName.P2.score).toBe(75);
    expect(byName.P2.rank).toBe(1);
  });

  it('produces accurate, verifiable final results', async () => {
    await (await judgeAgent(codes[2])).post('/api/judge/submit').send({}).expect(200);
    await fillSheet(codes[3], S[3]);
    const t = (await admin.get(`/api/competitions/${comp.id}/tally`)).body;
    const byName = Object.fromEntries(t.rows.map((r) => [r.name, r]));
    // P1: (70 + 80 + 70) / 3 = 73.333…  P2: (75 + 65 + 85) / 3 = 75  P3: (45 + 45 + 60) / 3 = 50
    expect(byName.P1.score).toBeCloseTo(73.3333333, 6);
    expect(byName.P1.displayScore).toBe(73.33);
    expect(byName.P2.score).toBe(75);
    expect(byName.P3.score).toBe(50);
    expect(t.rows.map((r) => [r.name, r.rank])).toEqual([['P2', 1], ['P1', 2], ['P3', 3]]);
    expect(byName.P1.judgeTotals).toEqual({ 1: 70, 2: 80, 3: 70 });
    expect(byName.P1.criterionAverages.C1).toBeCloseTo(41, 6);
  });

  it('finalizes into an immutable snapshot and publishes', async () => {
    await admin.post(`/api/competitions/${comp.id}/finalize`).send({}).expect(400);
    await admin.post(`/api/competitions/${comp.id}/finalize`).send({ confirm: true }).expect(200);
    const res1 = (await admin.get(`/api/competitions/${comp.id}/results`).expect(200)).body;
    expect(res1.rows[0].name).toBe('P2');
    // finalized competitions reject changes
    await admin.patch(`/api/competitions/${comp.id}`).send({ name: 'Changed' }).expect(409);
    await admin.put(`/api/competitions/${comp.id}/formula`).send({ formula: 'J1' }).expect(409);
    await admin.post(`/api/competitions/${comp.id}/contestants`).send({ name: 'Late' }).expect(409);

    // not public until published
    await request(app).get(`/api/public/results/${comp.id}`).expect(404);
    await admin.post(`/api/competitions/${comp.id}/publish`).send({}).expect(200);
    const pub = (await request(app).get(`/api/public/results/${comp.id}`).expect(200)).body;
    expect(pub.rows.map((r) => [r.rank, r.name, r.displayScore])).toEqual([[1, 'P2', 75], [2, 'P1', 73.33], [3, 'P3', 50]]);
    expect(pub.rows[0].judgeScores).toBeUndefined();
    const list = (await request(app).get('/api/public/results')).body;
    expect(list.map((x) => x.id)).toContain(comp.id);
  });

  it('snapshot is not altered by later database changes', async () => {
    // Even a direct score change in the database does not alter the finalized snapshot.
    await getPool().query('UPDATE scores SET value = 0');
    const pub = (await request(app).get(`/api/public/results/${comp.id}`)).body;
    expect(pub.rows[0].displayScore).toBe(75);
    // unpublish → reopen removes the snapshot from public view
    await admin.post(`/api/competitions/${comp.id}/reopen`).send({ confirm: true }).expect(409);
    await admin.post(`/api/competitions/${comp.id}/unpublish`).send({}).expect(200);
    await admin.post(`/api/competitions/${comp.id}/reopen`).send({ confirm: true }).expect(200);
    await request(app).get(`/api/public/results/${comp.id}`).expect(404);
  });
});

describe('formula equivalence, missing scores and tie-breaking', () => {
  it('equivalent visual-builder and manual formulas give identical results', async () => {
    const builder = await setupCompetition(admin, { name: 'Builder', formula: '(J1 + J2 + J3) / 3' });
    const manual = await setupCompetition(admin, { name: 'Manual', formula: 'sum(C1_AVG, C2_AVG)' });
    for (const n of [1, 2, 3]) {
      await fillSheet(builder.codes[n], S[n]);
      await fillSheet(manual.codes[n], S[n]);
    }
    const a = (await admin.get(`/api/competitions/${builder.comp.id}/tally`)).body.rows;
    const b = (await admin.get(`/api/competitions/${manual.comp.id}/tally`)).body.rows;
    expect(a.map((r) => [r.name, r.rank, r.displayScore])).toEqual(b.map((r) => [r.name, r.rank, r.displayScore]));
    a.forEach((r, i) => expect(r.score).toBeCloseTo(b[i].score, 9));
  });

  it('handles missing judges per the documented rules', async () => {
    const avg = await setupCompetition(admin, { name: 'MissingAvg', formula: 'avg(J1, J2, J3)' });
    const direct = await setupCompetition(admin, { name: 'MissingDirect', formula: '(J1 + J2 + J3) / 3' });
    for (const n of [1, 2]) {
      await fillSheet(avg.codes[n], S[n]);
      await fillSheet(direct.codes[n], S[n]);
    }
    const t1 = (await admin.get(`/api/competitions/${avg.comp.id}/tally`)).body;
    expect(t1.rows.find((r) => r.name === 'P1').score).toBe(75); // (70 + 80) / 2
    await admin.post(`/api/competitions/${avg.comp.id}/finalize`).send({ confirm: true }).expect(200);

    const t2 = (await admin.get(`/api/competitions/${direct.comp.id}/tally`)).body;
    expect(t2.rows.every((r) => r.rank === null && /J3/.test(r.error))).toBe(true);
    const f = await admin.post(`/api/competitions/${direct.comp.id}/finalize`).send({ confirm: true }).expect(409);
    expect(f.body.details).toHaveLength(3);
  });

  it('applies shared ranks or criteria tie-breaks as configured', async () => {
    const ties = {
      1: { P1: { A: 40, B: 10 }, P2: { A: 10, B: 40 }, P3: { A: 20, B: 20 } },
    };
    const shared = await setupCompetition(admin, { name: 'TieShared', judges: 1, formula: 'J1' });
    await fillSheet(shared.codes[1], ties[1]);
    let t = (await admin.get(`/api/competitions/${shared.comp.id}/tally`)).body;
    expect(t.rows.map((r) => [r.name, r.rank])).toEqual([['P1', 1], ['P2', 1], ['P3', 3]]);

    const c = (await admin.post('/api/competitions').send({ name: 'TieCriteria', entryType: 'individual' })).body;
    await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'A', maxScore: 50 });
    const withB = (await admin.post(`/api/competitions/${c.id}/criteria`).send({ name: 'B', maxScore: 50 })).body;
    const bId = withB.criteria.find((x) => x.name === 'B').id;
    await admin.put(`/api/competitions/${c.id}/judges`).send({ count: 1 });
    await admin.post(`/api/competitions/${c.id}/contestants/bulk`).send({ entries: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }] });
    await admin.patch(`/api/competitions/${c.id}`).send({ tieBreakMode: 'criteria', tieBreakCriteria: [bId] }).expect(200);
    await admin.put(`/api/competitions/${c.id}/formula`).send({ formula: 'J1', mode: 'builder' }).expect(200);
    const codes = (await admin.post(`/api/competitions/${c.id}/judges/codes`).send({})).body.issuedCodes;
    await admin.post(`/api/competitions/${c.id}/open`).send({}).expect(200);
    await fillSheet(codes[0].code, ties[1]);
    t = (await admin.get(`/api/competitions/${c.id}/tally`)).body;
    expect(t.rows.map((r) => [r.name, r.rank])).toEqual([['P2', 1], ['P1', 2], ['P3', 3]]);
    expect(t.rows[0].tieBreakApplied).toBe(true);
  });

  it('regenerating an access code signs out the previous judge session', async () => {
    const { comp, codes } = await setupCompetition(admin, { name: 'Regen' });
    const j = await judgeAgent(codes[1]);
    await j.get('/api/judge/sheet').expect(200);
    const judgeId = comp.judges[0].id;
    const r = await admin.post(`/api/competitions/${comp.id}/judges/${judgeId}/code`).send({}).expect(200);
    await j.get('/api/judge/sheet').expect(401);
    await judgeAgent(r.body.issuedCodes[0].code);
  });

  it('judges cannot sign in when the competition is not open', async () => {
    const { codes } = await setupCompetition(admin, { name: 'Closed', open: false });
    await request(app).post('/api/auth/judge/login').send({ code: codes[1] }).expect(403);
  });
});

describe('general tally sheet (team events vs local churches)', () => {
  it('separates Team Events and Local Church standings and counts only published competitions', async () => {
    const teamA = (await admin.post('/api/teams').send({ name: 'Team Alpha', scope: 'team' }).expect(201)).body;
    const teamB = (await admin.post('/api/teams').send({ name: 'Team Beta', scope: 'team' }).expect(201)).body;
    const churchX = (await admin.post('/api/teams').send({ name: 'Church North', scope: 'church' }).expect(201)).body;
    const churchY = (await admin.post('/api/teams').send({ name: 'Church South', scope: 'church' }).expect(201)).body;

    // Helper to run a 1-judge competition with rankPoints and linked teams
    const runEvent = async ({ name, scope, rankPoints, entries, scores, publish }) => {
      const comp = (await admin.post('/api/competitions').send({ name, scope, entryType: 'group', rankPoints }).expect(201)).body;
      await admin.post(`/api/competitions/${comp.id}/criteria`).send({ name: 'Score', maxScore: 100 }).expect(201);
      await admin.put(`/api/competitions/${comp.id}/judges`).send({ count: 1 }).expect(200);
      for (const e of entries) {
        await admin.post(`/api/competitions/${comp.id}/contestants`).send(e).expect(201);
      }
      await admin.put(`/api/competitions/${comp.id}/formula`).send({ formula: 'J1', mode: 'manual' }).expect(200);
      const code = (await admin.post(`/api/competitions/${comp.id}/judges/codes`).send({})).body.issuedCodes[0].code;
      await admin.post(`/api/competitions/${comp.id}/open`).send({}).expect(200);
      await fillSheet(code, scores);
      await admin.post(`/api/competitions/${comp.id}/finalize`).send({ confirm: true }).expect(200);
      if (publish) await admin.post(`/api/competitions/${comp.id}/publish`).send({}).expect(200);
      return comp;
    };

    // Cross-scope guard: cannot assign a Local Church to a Team Event contestant
    const guardComp = (await admin.post('/api/competitions').send({ name: 'Guard', scope: 'team', entryType: 'group' }).expect(201)).body;
    await admin.post(`/api/competitions/${guardComp.id}/contestants`).send({ name: 'Bad', teamId: churchX.id }).expect(400);

    // 1. Published Team Event: Alpha #1 (10 pts), Beta #2 (7 pts)
    await runEvent({
      name: 'Team Relay', scope: 'team', rankPoints: { 1: 10, 2: 7 },
      entries: [{ name: 'Alpha Squad', teamId: teamA.id }, { name: 'Beta Squad', teamId: teamB.id }],
      scores: { 'Alpha Squad': { Score: 95 }, 'Beta Squad': { Score: 85 } },
      publish: true,
    });
    // 2. Finalized (UNPUBLISHED) Team Event — must NOT be included yet
    await runEvent({
      name: 'Unpublished Team Event', scope: 'team', rankPoints: { 1: 50, 2: 10 },
      entries: [{ name: 'Alpha Squad', teamId: teamA.id }, { name: 'Beta Squad', teamId: teamB.id }],
      scores: { 'Alpha Squad': { Score: 50 }, 'Beta Squad': { Score: 99 } },
      publish: false,
    });
    // 3. Published Local Church Competition: Church South #1 (15 pts), Church North #2 (10 pts)
    await runEvent({
      name: 'Church Choir', scope: 'church', rankPoints: { 1: 15, 2: 10 },
      entries: [{ name: 'North Choir', teamId: churchX.id }, { name: 'South Choir', teamId: churchY.id }],
      scores: { 'North Choir': { Score: 88 }, 'South Choir': { Score: 94 } },
      publish: true,
    });

    const gt = (await request(app).get('/api/public/general-tally').expect(200)).body;
    expect(gt.team.competitions.map((c) => c.name)).toEqual(['Team Relay']);
    expect(gt.team.standings.map((s) => [s.rank, s.name, s.totalPoints])).toEqual([
      [1, 'Team Alpha', 10],
      [2, 'Team Beta', 7],
    ]);
    expect(gt.church.competitions.map((c) => c.name)).toEqual(['Church Choir']);
    expect(gt.church.standings.map((s) => [s.rank, s.name, s.totalPoints])).toEqual([
      [1, 'Church South', 15],
      [2, 'Church North', 10],
    ]);
  });

  it('supports one-by-one contestant submission, locks submitted contestants, and completes sheet on last contestant', async () => {
    const { comp, codes } = await setupCompetition(admin, {
      name: 'BlindJudging', judges: 1, criteria: [{ name: 'A', maxScore: 50 }, { name: 'B', maxScore: 50 }],
      contestants: ['First', 'Second'], formula: 'J1',
    });
    const j = await judgeAgent(codes[1]);
    const sheet = (await j.get('/api/judge/sheet').expect(200)).body;
    expect(sheet.submittedContestantIds).toEqual([]);
    const [ct1, ct2] = sheet.contestants;
    const [cr1, cr2] = sheet.criteria;

    // Incomplete contestant cannot be submitted
    await j.put('/api/judge/scores').send({ entries: [{ contestantId: ct1.id, criterionId: cr1.id, value: 40 }] }).expect(200);
    await j.post(`/api/judge/contestants/${ct1.id}/submit`).send({}).expect(409);

    // Complete ct1 and submit
    await j.put('/api/judge/scores').send({ entries: [{ contestantId: ct1.id, criterionId: cr2.id, value: 45 }] }).expect(200);
    const after1 = (await j.post(`/api/judge/contestants/${ct1.id}/submit`).send({}).expect(200)).body;
    expect(after1.submittedContestantIds).toEqual([ct1.id]);
    expect(after1.judge.submitted).toBe(false);

    // Editing locked ct1 is rejected
    await j.put('/api/judge/scores').send({ entries: [{ contestantId: ct1.id, criterionId: cr1.id, value: 10 }] }).expect(409);

    // Complete ct2 and submit -> automatically marks judge's full sheet submitted
    await j.put('/api/judge/scores').send({
      entries: [
        { contestantId: ct2.id, criterionId: cr1.id, value: 30 },
        { contestantId: ct2.id, criterionId: cr2.id, value: 35 },
      ],
    }).expect(200);
    const after2 = (await j.post(`/api/judge/contestants/${ct2.id}/submit`).send({}).expect(200)).body;
    expect(after2.judge.submitted).toBe(true);
    const tally = (await admin.get(`/api/competitions/${comp.id}/tally`).expect(200)).body;
    expect(tally.rows.map((r) => [r.name, r.displayScore])).toEqual([['First', 85], ['Second', 65]]);
  });
});
