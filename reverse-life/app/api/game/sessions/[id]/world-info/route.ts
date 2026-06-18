import { NextRequest, NextResponse } from 'next/server';
import { getSession, listEvidence, listLifeEvents, listMessages, listPersons, listTraitSignals } from '@/lib/game/db';
import { buildGameWorldInfo, buildWorldInfoEntriesFromGameContext } from '@/lib/game/world-info';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession(params.id);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });

  const [evidence, persons, events, traits, recentMessages] = await Promise.all([
    listEvidence(params.id),
    listPersons(params.id),
    listLifeEvents(params.id),
    listTraitSignals(params.id),
    listMessages(params.id, 20),
  ]);

  const input = { session, evidence, persons, events, traits, recentMessages };
  const entries = buildWorldInfoEntriesFromGameContext(input);
  const activated = buildGameWorldInfo(input, {
    budgetChars: Number(req.nextUrl.searchParams.get('budget') ?? 1800),
    scanDepth: Number(req.nextUrl.searchParams.get('depth') ?? 8),
  });

  return NextResponse.json({
    settings: {
      budgetChars: activated.budgetLimit,
      budgetUsed: activated.budgetUsed,
      skippedByBudget: activated.skippedByBudget,
    },
    entries: entries.map(entry => ({
      id: entry.id,
      title: entry.title,
      keys: entry.keys,
      secondaryKeys: entry.secondaryKeys ?? [],
      position: entry.position ?? 'before',
      sourceType: entry.sourceType,
      sourceRef: entry.sourceRef ?? null,
    })),
    activated: activated.activatedEntries.map(entry => ({
      id: entry.id,
      title: entry.title,
      position: entry.position ?? 'before',
      sourceType: entry.sourceType,
      matchedKeys: entry.matchedKeys,
      score: entry.score,
      content: entry.content,
    })),
    prompt: {
      before: activated.before,
      after: activated.after,
      atDepth: activated.atDepth,
    },
  });
}
