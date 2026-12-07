import React from 'react';
import { PieceType } from '../types/construction';

export const PieceIcon: React.FC<{ type: PieceType; className?: string }> = ({
  type,
  className = 'w-6 h-6',
}) => {
  switch (type) {
    case 'foundation_pad':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <path d="M4 22L16 27L28 22V18L16 23L4 18V22Z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M4 18L16 13L28 18L16 23L4 18Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M11 16L16 14L21 16V11L16 9L11 11V16Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <line x1="14" y1="6" x2="14" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="18" y1="6" x2="18" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'foundation_beam':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="3" y="15" width="26" height="9" rx="0.8" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.6" />
          <line x1="3" y1="18" x2="29" y2="18" stroke="currentColor" strokeWidth="1.2" />
          <path d="M2 24H30" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 2" />
        </svg>
      );
    case 'foundation_pile':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="7" y="7" width="18" height="6" rx="0.8" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.5" />
          <rect x="12" y="13" width="8" height="15" rx="1" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.5" />
          <line x1="13" y1="3" x2="13" y2="7" stroke="currentColor" strokeWidth="1.4" />
          <line x1="19" y1="3" x2="19" y2="7" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'concrete_column':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="12" y="4" width="8" height="24" rx="0.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.6" />
          <line x1="10" y1="28" x2="22" y2="28" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <line x1="14" y1="2" x2="14" y2="5" stroke="currentColor" strokeWidth="1.4" />
          <line x1="18" y1="2" x2="18" y2="5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'concrete_lintel':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="3" y="12" width="26" height="7" rx="0.6" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.6" />
          <line x1="6" y1="12" x2="6" y2="19" stroke="currentColor" strokeWidth="1.4" />
          <line x1="26" y1="12" x2="26" y2="19" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'brick_full':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="6" y="11" width="20" height="9" rx="0.8" fill="currentColor" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.6" />
          <rect x="6" y="20" width="20" height="3" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="11.5" cy="15.5" r="1.1" fill="currentColor" />
          <circle cx="16" cy="15.5" r="1.1" fill="currentColor" />
          <circle cx="20.5" cy="15.5" r="1.1" fill="currentColor" />
        </svg>
      );
    case 'brick_half':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="10" y="11" width="12" height="9" rx="0.8" fill="currentColor" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.6" />
          <rect x="10" y="20" width="12" height="3" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="14" cy="15.5" r="1.1" fill="currentColor" />
          <circle cx="18" cy="15.5" r="1.1" fill="currentColor" />
        </svg>
      );
    case 'brick_course':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="3" y="11" width="6" height="8" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.4" />
          <rect x="9.5" y="11" width="6" height="8" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.4" />
          <rect x="16" y="11" width="6" height="8" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.4" />
          <rect x="22.5" y="11" width="6.5" height="8" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.4" />
          <rect x="3" y="19.5" width="26" height="2.8" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 'window_frame':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="5" y="7" width="22" height="17" fill="#38bdf8" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.6" />
          <line x1="16" y1="7" x2="16" y2="24" stroke="currentColor" strokeWidth="1.5" />
          <line x1="4" y1="25" x2="28" y2="25" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'formwork_foundation':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="4" y="13" width="24" height="11" rx="0.8" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.5" />
          <line x1="9" y1="10" x2="9" y2="26" stroke="currentColor" strokeWidth="1.6" />
          <line x1="23" y1="10" x2="23" y2="26" stroke="currentColor" strokeWidth="1.6" />
          <line x1="4" y1="18" x2="28" y2="18" stroke="currentColor" strokeWidth="1.1" strokeDasharray="3 2" />
        </svg>
      );
    case 'formwork_column':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="10" y="4" width="12" height="24" rx="0.6" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.5" />
          <line x1="8" y1="10" x2="24" y2="10" stroke="currentColor" strokeWidth="1.6" />
          <line x1="8" y1="16" x2="24" y2="16" stroke="currentColor" strokeWidth="1.6" />
          <line x1="8" y1="22" x2="24" y2="22" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case 'formwork_beam':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="3" y="11" width="26" height="10" rx="0.6" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.5" />
          <line x1="8" y1="9" x2="8" y2="23" stroke="currentColor" strokeWidth="1.6" />
          <line x1="16" y1="9" x2="16" y2="23" stroke="currentColor" strokeWidth="1.6" />
          <line x1="24" y1="9" x2="24" y2="23" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case 'formwork_slab':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <path d="M4 14L16 9L28 14L16 19L4 14Z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <line x1="9" y1="16" x2="9" y2="26" stroke="currentColor" strokeWidth="1.5" />
          <line x1="23" y1="16" x2="23" y2="26" stroke="currentColor" strokeWidth="1.5" />
          <line x1="16" y1="19" x2="16" y2="27" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'wood_post':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="13" y="4" width="6" height="24" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth="1.6" />
          <line x1="16" y1="7" x2="16" y2="25" stroke="currentColor" strokeWidth="1" strokeDasharray="3 2" />
        </svg>
      );
    case 'wood_beam':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="3" y="13" width="26" height="6" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.6" />
          <line x1="6" y1="16" x2="26" y2="16" stroke="currentColor" strokeWidth="1" strokeDasharray="4 2" />
        </svg>
      );
    case 'wood_rafter':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <path d="M4 21L26 11L28 15L6 25L4 21Z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'wood_lath':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="3" y="14" width="26" height="4" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="8" cy="16" r="1" fill="currentColor" />
          <circle cx="24" cy="16" r="1" fill="currentColor" />
        </svg>
      );
    case 'floor_screed':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <path d="M4 19L16 14L28 19L16 24L4 19Z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M4 19V22L16 27L28 22V19" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <line x1="9" y1="15" x2="22" y2="10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'roof_tiles':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className}>
          <path d="M4 21L26 10L29 14L7 25L4 21Z" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <line x1="10" y1="18" x2="13" y2="22" stroke="currentColor" strokeWidth="1.3" />
          <line x1="16" y1="15" x2="19" y2="19" stroke="currentColor" strokeWidth="1.3" />
          <line x1="22" y1="12" x2="25" y2="16" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
  }
};
