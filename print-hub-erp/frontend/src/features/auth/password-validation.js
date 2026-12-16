export function passwordValidationError(value) {
    if (value.length < 8) return 'Password must be at least 8 characters.';
    if (new TextEncoder().encode(value).length > 72) return 'Password exceeds 72 UTF-8 bytes.';
    return '';
}
