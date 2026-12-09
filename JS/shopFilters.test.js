import { describe, it, expect } from 'vitest';
import { isItemUnlocked, filterShopItems } from './shopFilters.js';

const items = [
    { id: 'pink', category: 'marble', price: 300 },
    { id: 'classic', category: 'marble', price: 0 },
    { id: 'ocean', category: 'marble', price: 200 },
    { id: 'forest', category: 'landscape', price: 400 },
    { id: 'speed-boost', category: 'skill', price: 100 },
    { id: 'slowdown', category: 'skill', price: 150 }
];

const profile = {
    unlocked_items: ['pink']
};

describe('isItemUnlocked', () => {
    it('recognizes free items as unlocked', () => {
        expect(isItemUnlocked(items[1], profile)).toBe(true);
    });

    it('recognizes purchased items as unlocked', () => {
        expect(isItemUnlocked(items[0], profile)).toBe(true);
    });

    it('recognizes unpurchased items as locked', () => {
        expect(isItemUnlocked(items[2], profile)).toBe(false);
    });

    it('handles missing unlocked_items', () => {
        expect(isItemUnlocked(items[0], {})).toBe(false);
    });
    it('handles a missing profile', () => {
        expect(isItemUnlocked(items[0], null)).toBe(false);
    });
});

describe('filterShopItems', () => {
    it('filters items by category', () => {
        const result = filterShopItems(items, profile, 'landscape');
        expect(result.map(item => item.id)).toEqual(['forest']);
    });
    it('defaults to marbles when the category is invalid', () => {
        const result = filterShopItems(items, profile, undefined);
        expect(result.map(item => item.id))
            .toEqual(['pink', 'classic', 'ocean']);
    });

    it('preserves the default item order', () => {
        const result = filterShopItems(items, profile, 'marble');
        expect(result.map(item => item.id))
            .toEqual(['pink', 'classic', 'ocean']);
    });

    it('sorts prices from low to high', () => {
        const result = filterShopItems(items, profile, 'marble', 'low');
        expect(result.map(item => item.price)).toEqual([0, 200, 300]);
    });

    it('sorts prices from high to low', () => {
        const result = filterShopItems(items, profile, 'marble', 'high');
        expect(result.map(item => item.price)).toEqual([300, 200, 0]);
    });
    it('preserves the order of items with the same price', () => {
        const samePriceItems = [
            { id: 'pink', category: 'marble', price: 300 },
            { id: 'pearl', category: 'marble', price: 300 }
        ];
    
        const result = filterShopItems(
            samePriceItems, profile, 'marble', 'low'
        );
    
        expect(result.map(item => item.id))
            .toEqual(['pink', 'pearl']);
    });

    it('filters unlocked items', () => {
        const result = filterShopItems(
            items, profile, 'marble', 'default', 'unlocked'
        );
        expect(result.map(item => item.id)).toEqual(['pink', 'classic']);
    });

    it('filters locked items', () => {
        const result = filterShopItems(
            items, profile, 'marble', 'default', 'locked'
        );
        expect(result.map(item => item.id)).toEqual(['ocean']);
    });
    it('sorts locked items from high to low', () => {
        const moreItems = [
            ...items,
            { id: 'pearl', category: 'marble', price: 400 }
        ];
    
        const result = filterShopItems(
            moreItems, profile, 'marble', 'high', 'locked'
        );
    
        expect(result.map(item => item.id))
            .toEqual(['pearl', 'ocean']);
    });

    it('ignores ownership filters for skills', () => {
        const result = filterShopItems(
            items, profile, 'skill', 'default', 'unlocked'
        );
        expect(result.map(item => item.id))
            .toEqual(['speed-boost', 'slowdown']);
    });

    it('combines ownership filtering and price sorting', () => {
        const result = filterShopItems(
            items, profile, 'marble', 'low', 'unlocked'
        );
        expect(result.map(item => item.id)).toEqual(['classic', 'pink']);
    });

    it('returns an empty array when no items match', () => {
        expect(filterShopItems(items, profile, 'track')).toEqual([]);
    });

    it('does not modify the original items array', () => {
        const original = items.map(item => item.id);
        filterShopItems(items, profile, 'marble', 'low');
        expect(items.map(item => item.id)).toEqual(original);
    });
});