import { Injectable, signal } from '@angular/core';

export interface Shortcut {
    key: string;
    ctrlKey?: boolean;
    description: string;
}

@Injectable({ providedIn: 'root' })
export class KeyboardShortcutService {
    private readonly _showHelp = signal(false);
    readonly showHelp = this._showHelp.asReadonly();

    readonly shortcuts: Shortcut[] = [
        { key: 'k', ctrlKey: true, description: 'Global Search' },
        { key: 'n', description: 'New Task (on board)' },
        { key: 'Escape', description: 'Close modal/panel' },
        { key: '?', description: 'Show shortcuts help' },
    ];

    toggleHelp(): void { this._showHelp.update(v => !v); }
    closeHelp(): void { this._showHelp.set(false); }
}
