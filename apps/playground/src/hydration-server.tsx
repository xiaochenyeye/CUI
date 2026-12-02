import { renderToString } from 'react-dom/server';
import { RentalPreview } from './hydration-view';

export function render() { return renderToString(<RentalPreview />); }
