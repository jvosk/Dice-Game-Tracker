import { render } from 'preact';
import { App } from './App';
import { convertOldGames } from './oldFormat';
import './style.css';

convertOldGames(() => window.localStorage);

render(<App />, document.getElementById('app')!);
