import { POSES } from './poses.ts';
import { hasTechnique } from './technique.ts';

// ExerciseGuide requires a bundled asset for each of these keys.
const sprites = { 'march-place': true, 'step-jack': true, 'reverse-lunge': true, 'cat-cow': true };
export type SpriteId = keyof typeof sprites;

export function hasSprite(id: string): id is SpriteId {
  return Object.hasOwn(sprites, id);
}

export function hasMovementGuide(id: string): boolean {
  return hasTechnique(id) || Object.hasOwn(POSES, id) || hasSprite(id);
}
