import rough from 'roughjs';
import type { Options, PathInfo } from 'roughjs/bin/core';

const generator = rough.generator();

/**
 * Deterministic string-to-positive-integer hash for jitter-free roughjs seeds.
 */
export function hashSeed(input: string | number): number {
	const str = String(input);
	let hash = 2166136261;
	for (let i = 0; i < str.length; i++) {
		hash ^= str.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return (Math.abs(hash) % 2147483640) + 1;
}

export function roughRectPaths(
	x: number,
	y: number,
	width: number,
	height: number,
	seed: number,
	options?: Options
): PathInfo[] {
	if (width <= 0 || height <= 0) return [];
	const drawable = generator.rectangle(x, y, width, height, {
		roughness: 1.05,
		bowing: 0.9,
		strokeWidth: 1.6,
		stroke: '#1C1917',
		seed,
		...options
	});
	return generator.toPaths(drawable);
}

export function roughLinePaths(
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	seed: number,
	options?: Options
): PathInfo[] {
	const drawable = generator.line(x1, y1, x2, y2, {
		roughness: 0.9,
		bowing: 0.8,
		strokeWidth: 1.25,
		stroke: '#D6D0C4',
		seed,
		...options
	});
	return generator.toPaths(drawable);
}
