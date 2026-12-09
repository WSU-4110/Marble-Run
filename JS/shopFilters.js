// Check whether a regular shop item is unlocked
export function isItemUnlocked(item, profile) {
    return item.price === 0 ||
        (profile?.unlocked_items ?? []).includes(item.id);
}

// Filter and sort items in the selected category
export function filterShopItems(items, profile, category,
    priceSort = 'default', itemStatus = 'all') {

        const validCategories = ['marble', 'landscape', 'track', 'skill'];

        if (!validCategories.includes(category)) {
            category = 'marble';
        }
        
        let filtered = items.filter(item => item.category === category);

    // Skills are consumable, so ownership filters do not apply
    if (category !== 'skill') {
        if (itemStatus === 'unlocked') {
            filtered = filtered.filter(item => isItemUnlocked(item, profile));
        } else if (itemStatus === 'locked') {
            filtered = filtered.filter(item => !isItemUnlocked(item, profile));
        }
    }

    // Sort items by price
    if (priceSort === 'low') {
        filtered.sort((a, b) => a.price - b.price);
    } else if (priceSort === 'high') {
        filtered.sort((a, b) => b.price - a.price);
    }

    return filtered;
}