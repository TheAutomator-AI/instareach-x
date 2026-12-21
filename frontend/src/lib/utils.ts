export const MIN_TARGET_VIEWS = 10_000;
export const MAX_TARGET_VIEWS = 10_000_000;

export const INSTAGRAM_REEL_REGEX =
  /^https:\/\/(?:www\.|m\.)?instagram\.com\/(?:reel|reels)\/([A-Za-z0-9_-]{5,32})(?:\/)?(?:\?.*)?$/i;

export function validateReelUrl(url: string): {
  valid: boolean;
  shortcode?: string;
  normalized?: string;
  error?: string;
} {
  const cleaned = url.trim();
  if (!cleaned) {
    return { valid: false, error: "Instagram Reel URL is required." };
  }
  const match = INSTAGRAM_REEL_REGEX.exec(cleaned);
  if (!match) {
    return {
      valid: false,
      error:
        "Enter a valid HTTPS Instagram Reel URL (e.g. https://www.instagram.com/reel/SHORTCODE/).",
    };
  }
  return {
    valid: true,
    shortcode: match[1],
    normalized: `https://www.instagram.com/reel/${match[1]}/`,
  };
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toLocaleString("en-US");
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function previewCampaignCode(): string {
  const year = new Date().getUTCFullYear();
  const hex = Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .toUpperCase()
    .padStart(6, "0");
  return `IRX-${year}-${hex}`;
}

export function cn(...classes: Array<string | undefined | null | false>): string {
  return classes.filter(Boolean).join(" ");
}
