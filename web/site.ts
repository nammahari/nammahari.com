import { startDots } from './dots.ts';
import { find } from './find.ts';
import { startGame } from './game.ts';

const game = startGame(find('#game', HTMLElement)), dots = document.getElementById('dots');
if (dots instanceof HTMLCanvasElement) startDots(dots, game);
