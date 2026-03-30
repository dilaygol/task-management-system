import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class StorageService {

    /**
     * localStorage'dan değer okur ve JSON parse eder.
     * Key bulunamazsa veya parse hatası olursa null döner.
     */
    get<T>(key: string): T | null {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) {
                return null;
            }
            return JSON.parse(raw) as T;
        } catch {
            console.warn(`StorageService: "${key}" parse edilemedi.`);
            return null;
        }
    }

    /**
     * Değeri JSON stringify ederek localStorage'a yazar.
     */
    set<T>(key: string, value: T): void {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            console.error(`StorageService: "${key}" yazılamadı.`);
        }
    }

    /**
     * localStorage'dan belirtilen key'i siler.
     */
    delete(key: string): void {
        localStorage.removeItem(key);
    }

    /**
     * Belirtilen prefix ile başlayan tüm key'lerin değerlerini
     * dizi olarak döndürür.
     * Workspace UUID prefix'i ile veri filtreleme için kullanılır.
     * Örnek: getByPrefix('acme_projects') → tüm Acme projelerini döner.
     */
    getByPrefix<T>(prefix: string): T[] {
        const results: T[] = [];

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(prefix)) {
                const item = this.get<T>(key);
                if (item !== null) {
                    results.push(item);
                }
            }
        }

        return results;
    }
}
