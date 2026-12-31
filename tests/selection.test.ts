import { describe, expect, it } from 'vitest';
import { addRangeSelection, pruneSelection, toggleSelection } from '../src/lib/selection';

describe('selection helpers', () => {
  it('toggles items on and off without mutating the previous set', () => {
    const first = toggleSelection(new Set<string>(), 'a');
    expect([...first]).toEqual(['a']);
    const second = toggleSelection(first, 'b');
    expect([...second]).toEqual(['a', 'b']);
    expect([...first]).toEqual(['a']);
    const third = toggleSelection(second, 'a');
    expect([...third]).toEqual(['b']);
  });

  it('adds an inclusive range from the anchor to the target in either direction', () => {
    const ordered = ['a', 'b', 'c', 'd', 'e'];
    const fromMiddle = addRangeSelection(new Set<string>(), ordered, 'b', 'd');
    expect([...fromMiddle]).toEqual(['b', 'c', 'd']);

    const backwards = addRangeSelection(new Set<string>(['a']), ordered, 'e', 'c');
    expect([...backwards].sort()).toEqual(['a', 'c', 'd', 'e']);

    const single = addRangeSelection(new Set<string>(), ordered, 'c', 'c');
    expect([...single]).toEqual(['c']);
  });

  it('falls back to a toggle when the anchor or target is not in the ordered list', () => {
    const ordered = ['a', 'b', 'c'];
    expect([...addRangeSelection(new Set<string>(), ordered, null, 'b')]).toEqual(['b']);
    expect([...addRangeSelection(new Set<string>(['a']), ordered, 'missing', 'b')]).toEqual(['a', 'b']);
  });

  it('prunes ids that are no longer visible and reports when nothing changed', () => {
    const allowed = new Set(['a', 'c']);
    expect(pruneSelection(new Set(['a', 'c']), allowed)).toBeNull();
    const pruned = pruneSelection(new Set(['a', 'b', 'c']), allowed);
    expect(pruned && [...pruned]).toEqual(['a', 'c']);
    expect(pruneSelection(new Set<string>(), allowed)).toBeNull();
  });
});
