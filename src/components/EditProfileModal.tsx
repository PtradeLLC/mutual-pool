import React, { useState } from 'react';
import { User, GigPlatform, UserRole, calculateAccountAgeDays } from '../types';
import { hasFleet } from '../lib/gigPlatform';
import { X, Camera, User as UserIcon, Upload, Check, Sparkles, Calendar, ShieldCheck } from 'lucide-react';
import { updateProfile } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { saveUserToFirestore } from '../lib/firestoreService';
import { TraditionSelect } from './TraditionSelect';
import { useTranslation } from '../i18n';
import { isUsageDataOff, setUsageDataOff } from '../lib/telemetry';
import { DeleteAccountSection } from './DeleteAccountSection';
import { isNativeApp, serverUrl } from '../lib/native';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onUpdateUser: (updatedUser: User) => void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUpdateUser,
}) => {
  const { t } = useTranslation();
  const [displayName, setDisplayName] = useState(currentUser.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl || '');
  const [platform, setPlatform] = useState<GigPlatform>(currentUser.platform || 'DoorDash');
  const [role, setRole] = useState<UserRole>(currentUser.role || 'RIDER');
  const [traditionId, setTraditionId] = useState<string>(currentUser.traditionId || '');

  // Compute initial join date string YYYY-MM-DD
  const getInitialJoinDate = () => {
    if (currentUser.accountAgeDays && currentUser.accountAgeDays > 1) {
      if (currentUser.createdAt) {
        try {
          const createdTime = new Date(currentUser.createdAt).getTime();
          if (!isNaN(createdTime)) {
            const tenureFromCreated = Math.floor((Date.now() - createdTime) / (1000 * 60 * 60 * 24));
            if (tenureFromCreated >= currentUser.accountAgeDays) {
              return new Date(currentUser.createdAt).toISOString().split('T')[0];
            }
          }
        } catch {}
      }
      const d = new Date(Date.now() - currentUser.accountAgeDays * 24 * 60 * 60 * 1000);
      return d.toISOString().split('T')[0];
    }
    if (currentUser.createdAt) {
      try {
        const d = new Date(currentUser.createdAt);
        if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
      } catch {}
    }
    return new Date().toISOString().split('T')[0];
  };

  const [joinDate, setJoinDate] = useState<string>(getInitialJoinDate());
  const [loading, setLoading] = useState(false);
  // App health and usage data (src/lib/telemetry.ts): on unless turned off here.
  const [shareUsage, setShareUsage] = useState(!(currentUser.usageDataOptOut || isUsageDataOff()));
  const toggleShareUsage = async (on: boolean) => {
    setShareUsage(on);
    setUsageDataOff(!on);
    try {
      await fetch('/api/telemetry/preference', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ optOut: !on }) });
    } catch { /* the device setting already applies */ }
  };
  // Monday and Friday savings tip emails (server: POST /api/users/email-preferences).
  const [savingsTips, setSavingsTips] = useState(!currentUser.savingsTipsOptOut);
  const toggleSavingsTips = async (on: boolean) => {
    setSavingsTips(on);
    try {
      const res = await fetch('/api/users/email-preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ savingsTips: on }) });
      if (!res.ok) setSavingsTips(!on);
    } catch {
      setSavingsTips(!on);
    }
  };
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  // Every hook must run before the early return below (React error #310 otherwise).
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  if (!isOpen) return null;

  // Uploads are saved as a path on this site (/api/avatars/...), which is not a
  // web address a url field accepts, so the field stays empty for them.
  const uploadedPhoto = avatarUrl.startsWith('/');

  const currentComputedTenure = calculateAccountAgeDays(
    joinDate ? new Date(`${joinDate}T12:00:00Z`).toISOString() : undefined,
    currentUser.accountAgeDays || 1
  );

  const handleApplyPresetDays = (daysAgo: number) => {
    const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    setJoinDate(d.toISOString().split('T')[0]);
  };

  // The photo is uploaded straight away; the server resizes it and returns a
  // short URL, which is what gets saved with the profile.
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image file must be smaller than 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = async () => {
      if (typeof reader.result !== 'string') return;
      setUploadingPhoto(true);
      setError('');
      try {
        const res = await fetch('/api/users/avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photo: reader.result }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.avatarUrl) throw new Error(data.message || 'The photo could not be uploaded.');
        setAvatarUrl(data.avatarUrl);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The photo could not be uploaded.');
      } finally {
        setUploadingPhoto(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateInitialsAvatar = () => {
    const nameToUse = displayName.trim() || 'User';
    const generated = `https://ui-avatars.com/api/?name=${encodeURIComponent(nameToUse)}&background=005FB8&color=fff&size=300`;
    setAvatarUrl(generated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess(false);

    try {
      const finalAvatar = avatarUrl.trim() || `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'User')}&background=005FB8&color=fff&size=300`;
      const finalCreatedAt = joinDate ? new Date(`${joinDate}T12:00:00Z`).toISOString() : (currentUser.createdAt || new Date().toISOString());
      const computedTenure = calculateAccountAgeDays(finalCreatedAt, 1);

      const updatedUser: User = {
        ...currentUser,
        displayName: displayName.trim() || currentUser.displayName,
        avatarUrl: finalAvatar,
        platform,
        role,
        traditionId: traditionId || undefined,
        createdAt: finalCreatedAt,
        accountAgeDays: computedTenure,
      };

      // 1. Update Firebase Auth Profile if user is logged in
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, {
          displayName: updatedUser.displayName,
          // Firebase needs an absolute URL; uploaded photos are served by this site.
          photoURL: finalAvatar.startsWith('/') ? (isNativeApp() ? serverUrl(finalAvatar) : `${window.location.origin}${finalAvatar}`) : finalAvatar,
        });
      }

      // 2. Save to Firestore
      await saveUserToFirestore(updatedUser);

      // 3. Sync with local state and backend
      onUpdateUser(updatedUser);

      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1000);
    } catch (err: unknown) {
      console.error('Error updating profile:', err);
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Failed to update profile.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 relative max-h-[90vh] overflow-y-auto">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-full hover:bg-gray-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#005FB8]">
            <UserIcon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#111827]">Edit Profile & Tenure</h3>
            <p className="text-xs text-[#6B7280]">Update display info, platform, role and member start date</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 rounded-xl text-xs flex items-center gap-2 font-semibold">
            <Check className="w-4 h-4" />
            Profile updated successfully!
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar Preview & File Input */}
          <div className="flex flex-col items-center gap-3 bg-gray-50 p-4 rounded-xl border border-gray-200">
            <div className="relative group">
              <img
                src={avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'User')}&background=005FB8&color=fff&size=300`}
                alt="Profile Preview"
                className="w-20 h-20 rounded-full object-cover ring-4 ring-white shadow-md"
              />
              <label
                htmlFor="avatar-file-input"
                className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                title="Upload new image"
              >
                <Camera className="w-6 h-6" />
              </label>
              <input
                id="avatar-file-input"
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <label
                htmlFor="avatar-file-input"
                className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-xs font-semibold text-[#111827] flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#005FB8]" />
                <span>{uploadingPhoto ? 'Uploading…' : 'Upload Photo'}</span>
              </label>

              <button
                type="button"
                onClick={handleGenerateInitialsAvatar}
                className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-xs font-semibold text-[#005FB8] flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate Avatar</span>
              </button>
            </div>
          </div>

          {/* Custom Avatar URL Field */}
          <div>
            <label htmlFor="avatar-url-input" className="block text-xs font-bold text-[#374151] mb-1">
              Image URL (Optional)
            </label>
            <input
              id="avatar-url-input"
              type="url"
              value={uploadedPhoto ? '' : avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://example.com/my-photo.jpg"
              className="w-full px-3.5 py-2 text-xs border border-gray-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#005FB8]"
            />
            {uploadedPhoto && <p className="mt-1 text-[11px] text-[#6B7280]">Using your uploaded photo. Only fill this in to use an image from the web instead.</p>}
          </div>

          {/* Display Name */}
          <div>
            <label className="block text-xs font-bold text-[#374151] mb-1">
              Display Name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Chris Bitoye"
              className="w-full px-3.5 py-2 text-xs border border-gray-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#005FB8]"
            />
          </div>

          {/* Primary Gig Platform & Role (no work role for Non-essential/Other members) */}
          <div className={`grid grid-cols-1 gap-3 ${hasFleet(platform) ? 'sm:grid-cols-2' : ''}`}>
            <div>
              <label className="block text-xs font-bold text-[#374151] mb-1">
                Primary Gig Platform
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as GigPlatform)}
                className="w-full px-3.5 py-2 text-xs border border-gray-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#005FB8] bg-white"
              >
                <option value="DoorDash">DoorDash</option>
                <option value="Uber Eats">Uber Eats</option>
                <option value="Instacart">Instacart</option>
                <option value="Lyft">Lyft</option>
                <option value="Grubhub">Grubhub</option>
                <option value="Spark">Spark (Walmart)</option>
                <option value="Amazon Flex">Amazon Flex</option>
                <option value="Other">Non-essential/Other</option>
              </select>
            </div>

            {hasFleet(platform) && (
            <div>
              <label className="block text-xs font-bold text-[#374151] mb-1">
                Work Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3.5 py-2 text-xs border border-gray-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#005FB8] bg-white"
              >
                <option value="RIDER">Delivery Rider / Courier</option>
                <option value="DRIVER">Rideshare / Fleet Driver</option>
                <option value="POD_ADMIN">Pod Administrator</option>
                <option value="ADVERTISER">Brand Advertiser / Campaign Sponsor</option>
                <option value="Admin">Site Administrator (Admin)</option>
                <option value="SUPER_ADMIN">Platform Super Admin</option>
              </select>
            </div>
            )}
          </div>

          <TraditionSelect
            value={traditionId}
            onChange={setTraditionId}
            labelClassName="block text-xs font-bold text-[#374151] mb-1"
            className="w-full px-3.5 py-2 text-xs border border-gray-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#005FB8] bg-white"
          />

          {/* Member Tenure & Join Date Section */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#005FB8]" />
                <label className="text-xs font-bold text-[#111827]">
                  Member Join Date & Tenure
                </label>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-blue-100 text-[#005FB8] border border-blue-200">
                {currentComputedTenure === 1 ? '1 day tenure' : `${currentComputedTenure} days tenure`}
              </span>
            </div>

            <p className="text-[11px] text-[#6B7280] mb-2.5">
              Set your actual start date to accurately reflect your verified driver tenure on the dashboard.
            </p>

            <input
              type="date"
              value={joinDate}
              max={new Date().toISOString().split('T')[0]}
              onChange={(e) => setJoinDate(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#005FB8] mb-2 font-mono"
            />

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-gray-500 mr-1">Quick Set:</span>
              <button
                type="button"
                onClick={() => handleApplyPresetDays(0)}
                className="px-2 py-0.5 text-[10px] font-medium bg-white hover:bg-gray-100 border border-gray-300 rounded-md transition-colors cursor-pointer"
              >
                Today (1d)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPresetDays(30)}
                className="px-2 py-0.5 text-[10px] font-medium bg-white hover:bg-gray-100 border border-gray-300 rounded-md transition-colors cursor-pointer"
              >
                1 Month (30d)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPresetDays(90)}
                className="px-2 py-0.5 text-[10px] font-bold bg-blue-50 hover:bg-blue-100 text-[#005FB8] border border-blue-200 rounded-md transition-colors cursor-pointer"
                title="Unlocks Seasoned Member Pod Privileges"
              >
                90d (Seasoned)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPresetDays(180)}
                className="px-2 py-0.5 text-[10px] font-medium bg-white hover:bg-gray-100 border border-gray-300 rounded-md transition-colors cursor-pointer"
              >
                6 Mos (180d)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPresetDays(365)}
                className="px-2 py-0.5 text-[10px] font-medium bg-white hover:bg-gray-100 border border-gray-300 rounded-md transition-colors cursor-pointer"
              >
                1 Year (365d)
              </button>
            </div>
          </div>

          {/* Savings tip emails */}
          <label className="flex items-start gap-2 p-3 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-700 cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-[#005FB8]" checked={savingsTips} onChange={e => void toggleSavingsTips(e.target.checked)} />
            <span>
              <span className="font-semibold text-[#111827] block">Email me savings tips</span>
              Short tips on building savings habits, every Monday and Friday. Emails about your pods and payments always arrive.
            </span>
          </label>

          {/* App health and usage data */}
          <label className="flex items-start gap-2 p-3 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-700 cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-[#005FB8]" checked={shareUsage} onChange={e => toggleShareUsage(e.target.checked)} />
            <span>
              <span className="font-semibold text-[#111827] block">{t('feedback.shareUsageLabel' as any)}</span>
              {t('feedback.shareUsageDesc' as any)}
            </span>
          </label>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || uploadingPhoto}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-100 border border-slate-300 hover:bg-slate-200 text-slate-900 shadow-xs disabled:opacity-50 transition-all flex items-center gap-2"
            >
              {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
        <DeleteAccountSection />
      </div>
    </div>
  );
};
