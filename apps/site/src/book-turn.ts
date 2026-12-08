import { mountMotionBook } from 'cui-motion';
import './book-turn.css';

export const mountBook = mountMotionBook;
export type BookControls = ReturnType<typeof mountMotionBook>;
