// Line diff (longest common subsequence) for showing two versions of a note
// side by side, with the lines that only one side has highlighted.

export interface DiffLine {
	text: string;
	/** Not in the other version. */
	changed: boolean;
}

/** Above this many line pairs the table would be too big: mark nothing. */
const MAX_CELLS = 4_000_000;

export function lineDiff(a: string, b: string): { left: DiffLine[]; right: DiffLine[] } {
	const A = a.split('\n');
	const B = b.split('\n');
	const n = A.length;
	const m = B.length;
	if (n * m > MAX_CELLS) {
		return {
			left: A.map((text) => ({ text, changed: false })),
			right: B.map((text) => ({ text, changed: false }))
		};
	}
	// lcs[i][j] = LCS length of A[i..] and B[j..]
	const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			lcs[i][j] = A[i] === B[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
		}
	}
	const inA = new Array<boolean>(n).fill(false);
	const inB = new Array<boolean>(m).fill(false);
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (A[i] === B[j]) {
			inA[i++] = true;
			inB[j++] = true;
		} else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
		else j++;
	}
	return {
		left: A.map((text, k) => ({ text, changed: !inA[k] })),
		right: B.map((text, k) => ({ text, changed: !inB[k] }))
	};
}

/** Conflict markers left in a text that was combined by hand. */
export const hasConflictMarkers = (text: string) => /^(<{7}|={7}|>{7})( |$)/m.test(text);
