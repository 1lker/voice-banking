/** Gemini Live setup: our OpenAI-style tool specs convert to valid functionDeclarations. */
import { describe, expect, it } from 'vitest';
import { buildTools } from '@/platform/agent/build';
import { rt } from '@/platform/runtime/state';
import { buildGeminiSetup, toGeminiSchema } from '@/platform/voice/gemini-setup';

const TYPES = new Set(['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'ARRAY', 'OBJECT']);
const ALLOWED = new Set([
  'type',
  'description',
  'properties',
  'required',
  'enum',
  'items',
  'format',
  'nullable',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'pattern',
  'anyOf',
  'title',
  'propertyOrdering'
]);

function check(s: Record<string, unknown>, path: string) {
  for (const k of Object.keys(s)) expect(ALLOWED.has(k), `${path}.${k}`).toBe(true);
  if (!s.anyOf) expect(TYPES.has(String(s.type)), `${path}.type=${String(s.type)}`).toBe(true);
  if (s.enum) expect((s.enum as unknown[]).every((x) => typeof x === 'string')).toBe(true);
  for (const [k, v] of Object.entries((s.properties as Record<string, any>) ?? {}))
    check(v, `${path}.${k}`);
  if (s.items) check(s.items as Record<string, unknown>, `${path}[]`);
  for (const b of (s.anyOf as Record<string, unknown>[]) ?? []) check(b, `${path}|`);
}

describe.each(rt().banks.map((b) => b))('gemini setup: $id', (bank) => {
  it('converts every tool to a Gemini functionDeclaration', () => {
    for (const lang of bank.languages) {
      const tools = buildTools(bank, lang);
      const setup = buildGeminiSetup({
        model: 'gemini-3.8-live',
        instructions: 'x',
        tools,
        voice: 'Kore',
        mode: 'ptt'
      });
      const decls = setup.tools[0].functionDeclarations;
      expect(decls.length).toBe(tools.length);
      for (const d of decls) {
        expect(d.name).toMatch(/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/);
        if ('parameters' in d) check(d.parameters as Record<string, unknown>, d.name);
      }
      expect(setup.model).toBe('models/gemini-3.8-live');
      expect(setup.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);
    }
  });
});

describe('toGeminiSchema', () => {
  it('handles nullable, const, additionalProperties', () => {
    expect(
      toGeminiSchema({
        type: 'object',
        additionalProperties: false,
        properties: {
          a: { type: ['string', 'null'] },
          b: { const: 'x' },
          c: { anyOf: [{ type: 'number', minimum: 1 }, { type: 'null' }] },
          d: { type: 'string', format: 'email' }
        },
        required: ['a']
      })
    ).toEqual({
      type: 'OBJECT',
      properties: {
        a: { type: 'STRING', nullable: true },
        b: { type: 'STRING', enum: ['x'] },
        c: { type: 'NUMBER', minimum: 1, nullable: true },
        d: { type: 'STRING' }
      },
      required: ['a']
    });
  });
});
