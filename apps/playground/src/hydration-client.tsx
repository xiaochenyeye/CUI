import { hydrateRoot } from 'react-dom/client';
import { RentalPreview } from './hydration-view';

hydrateRoot(document.querySelector('#app')!, <RentalPreview />);
