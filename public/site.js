import { startGame } from './game.js';
import { startDots } from './dots.js';

const game = startGame(document.getElementById('game')), dots = document.getElementById('dots');
if (dots) startDots(dots, game);
