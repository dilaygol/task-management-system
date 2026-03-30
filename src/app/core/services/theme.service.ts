import { Injectable, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, DOCUMENT } from '@angular/common';

@Injectable({ providedIn: 'root' })
export class ThemeService {
    private readonly document = inject(DOCUMENT);
    private readonly platformId = inject(PLATFORM_ID);

    private readonly _isDark = signal(false);
    readonly isDark = this._isDark.asReadonly();

    init(): void {
        if (!isPlatformBrowser(this.platformId)) return;
        const saved = localStorage.getItem('theme');
        if (saved === 'dark') {
            this._isDark.set(true);
            this.document.body.classList.add('dark');
        } else if (!saved) {
            // Check system preference
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            if (prefersDark) {
                this._isDark.set(true);
                this.document.body.classList.add('dark');
            }
        }
    }

    toggle(): void {
        this._isDark.update(v => !v);
        if (this._isDark()) {
            this.document.body.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        } else {
            this.document.body.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        }
    }
}
