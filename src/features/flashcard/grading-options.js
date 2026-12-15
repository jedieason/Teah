export const GRADING_LEVELS = [
    ['smart', '開啟'], ['exact', '關閉']
];

// Migrate legacy multi-level or spelling-only settings to smart (on) / exact (off).
export function gradingLevel(value) {
    if (value === 'exact' || value === 'strict' || value === 'off' || value === false) return 'exact';
    return 'smart';
}

export function isSmartGrading(value) {
    return gradingLevel(value) === 'smart';
}

export function gradingOptions(options) {
    const { useGemini, ...rest } = options;
    return { ...rest, grading: gradingLevel(options.grading) };
}
