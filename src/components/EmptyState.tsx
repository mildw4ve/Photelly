import {
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  Image as ImageIcon,
  Loader2,
  SearchX,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../lib/i18n';
import { BrandLogo } from './Brand';

interface OnboardingProps {
  onAddFolders: () => void;
  adding: boolean;
}

export function Onboarding({ onAddFolders, adding }: OnboardingProps) {
  const { t } = useI18n();
  return (
    <div className="empty-wrap onboarding" data-testid="onboarding">
      <div className="onboarding-art" aria-hidden="true">
        <span className="art-glow" />
        <span className="stack-card stack-back">
          <span className="stack-sky sky-a" />
        </span>
        <span className="stack-card stack-mid">
          <span className="stack-sky sky-b" />
          <Heart size={22} className="stack-heart" fill="currentColor" />
        </span>
        <span className="stack-card stack-front">
          <span className="stack-sky sky-c" />
          <span className="stack-sun" />
          <span className="stack-hill hill-one" />
          <span className="stack-hill hill-two" />
        </span>
        <span className="stack-logo">
          <BrandLogo size={46} />
        </span>
      </div>

      <span className="eyebrow-pill">
        <ShieldCheck size={14} />
        {t('Stored on this PC')}
      </span>
      <h2>{t('Your photos, all in one place')}</h2>
      <p className="empty-description">
        {t('Add folders from your PC to build your gallery. Your files stay exactly where they are — Photelly indexes them in place.')}
      </p>

      <div className="empty-actions">
        <button type="button" className="primary-btn" onClick={onAddFolders} disabled={adding}>
          {adding ? <Loader2 size={18} className="spin" /> : <FolderPlus size={18} />}
          {adding ? t('Adding folders…') : t('Add folders')}
        </button>
      </div>

      <div className="onboarding-features">
        <div className="feature-chip">
          <span className="feature-icon">
            <HardDrive size={17} />
          </span>
          <span>
            <strong>{t('Local library')}</strong>
            <em>{t('Files stay on your disk')}</em>
          </span>
        </div>
        <div className="feature-chip">
          <span className="feature-icon">
            <Zap size={17} />
          </span>
          <span>
            <strong>{t('Instant thumbnails')}</strong>
            <em>{t('Generated on demand')}</em>
          </span>
        </div>
        <div className="feature-chip">
          <span className="feature-icon">
            <Sparkles size={17} />
          </span>
          <span>
            <strong>{t('Subfolder browsing')}</strong>
            <em>{t('Every folder in the sidebar')}</em>
          </span>
        </div>
      </div>

      <p className="onboarding-formats">
        {t('Works with JPG, PNG, WebP, GIF, BMP, TIFF, HEIC, AVIF, MP4, MOV, WebM and more.')}
      </p>
    </div>
  );
}

interface EmptyStateProps {
  icon: 'search' | 'folder' | 'favorites' | 'missing';
  title: string;
  description: string;
  actions?: ReactNode;
}

export function EmptyState({ icon, title, description, actions }: EmptyStateProps) {
  return (
    <div className="empty-wrap" data-testid="empty-state">
      <div className={`empty-icon empty-icon-${icon}`} aria-hidden="true">
        {icon === 'search' && <SearchX size={30} />}
        {icon === 'folder' && <FolderOpen size={30} />}
        {icon === 'favorites' && <Heart size={30} />}
        {icon === 'missing' && <TriangleAlert size={30} />}
      </div>
      <h2>{title}</h2>
      <p className="empty-description">{description}</p>
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  );
}

export function EmptyStateHint({ children }: { children: ReactNode }) {
  return (
    <p className="empty-hint">
      <ImageIcon size={14} aria-hidden="true" />
      {children}
    </p>
  );
}
