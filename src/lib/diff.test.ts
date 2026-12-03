import { describe, expect, it } from 'vitest';
import { hasConflictMarkers, lineDiff } from './diff';

describe('lineDiff', () => {
	it('marks the lines only one side has', () => {
		const { left, right } = lineDiff('a\nb\nc', 'a\nx\nc\nd');
		expect(left.map((l) => l.changed)).toEqual([false, true, false]);
		expect(right.map((l) => l.changed)).toEqual([false, true, false, true]);
	});
});

describe('hasConflictMarkers', () => {
	it('finds markers at line starts only', () => {
		expect(hasConflictMarkers('x\n<<<<<<< mine\ny')).toBe(true);
		expect(hasConflictMarkers('x\n=======\ny')).toBe(true);
		expect(hasConflictMarkers('a <<<<<<< b\n==== heading')).toBe(false);
	});
});
