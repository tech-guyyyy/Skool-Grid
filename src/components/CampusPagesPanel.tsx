import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Clock, Flag, Plus, UserCheck, UserPlus } from 'lucide-react';
import { db } from '../firebase';
import { CampusPage, FollowRelation, UserProfile } from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import {
  clampStr,
  FIELD_LIMITS,
  isSafeHttpUrl,
  PAGE_CATEGORIES,
  sanitizeHandleInput,
} from '../utils/validation';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';

interface CampusPagesPanelProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  pages: CampusPage[];
  follows: FollowRelation[];
  onToggleFollow: (target: {
    type: 'user' | 'page';
    id: string;
    name: string;
    handle: string;
  }) => Promise<void>;
  demoHandlers?: {
    onRequestPage: (page: Omit<CampusPage, 'id' | 'createdAt' | 'updatedAt'>) => void;
  };
}

export const CampusPagesPanel: React.FC<CampusPagesPanelProps> = ({
  currentUser,
  isAdmin,
  pages,
  follows,
  onToggleFollow,
  demoHandlers,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [category, setCategory] = useState<string>(PAGE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const followedPageIds = new Set(
    follows.filter((f) => f.targetType === 'page').map((f) => f.targetId)
  );

  const approvedPages = pages.filter((p) => p.status === 'approved');
  const myPendingPages = pages.filter(
    (p) => p.status === 'pending' && (p.ownerId === currentUser.uid || isAdmin)
  );

  const handleSubmitPage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampStr(name, FIELD_LIMITS.pageName);
    const cleanHandle = sanitizeHandleInput(handle || cleanName);
    const cleanDesc = clampStr(description, FIELD_LIMITS.pageDescription);
    if (cleanName.length < 2 || cleanHandle.length < 2 || cleanDesc.length < 2) {
      setNotice('Please provide a valid page name, @handle, and description.');
      return;
    }

    const safeAvatar = isSafeHttpUrl(avatarUrl) ? clampStr(avatarUrl, FIELD_LIMITS.url) : '';
    const payload: Omit<CampusPage, 'id' | 'createdAt' | 'updatedAt'> = {
      name: cleanName,
      handle: cleanHandle,
      handleLower: cleanHandle.toLowerCase(),
      category: clampStr(category, FIELD_LIMITS.pageCategory),
      description: cleanDesc,
      ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
      ownerId: currentUser.uid,
      ownerName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
      ownerHandle: currentUser.username || 'futminna_student',
      status: isAdmin ? 'approved' : 'pending',
      verifiedTick: isAdmin,
      followersCount: 1,
    };

    if (demoHandlers) {
      demoHandlers.onRequestPage(payload);
      setName('');
      setHandle('');
      setDescription('');
      setAvatarUrl('');
      setShowCreate(false);
      setNotice(
        isAdmin
          ? `Page "${cleanName}" created and approved.`
          : `Page "${cleanName}" submitted for Admin approval.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'pages'), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setName('');
      setHandle('');
      setDescription('');
      setAvatarUrl('');
      setShowCreate(false);
      setNotice(
        isAdmin
          ? `Page "${cleanName}" published and verified.`
          : `Page "${cleanName}" (@${cleanHandle}) submitted and awaiting Admin approval.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'pages');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Campus Pages & Societies</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Follow verified student communities like Campus Wave and FUTMINNA IEEE, or apply to launch a new page.
          </p>
        </div>

        {!currentUser.muted && !currentUser.suspended && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {showCreate ? 'Close Form' : 'Create Page'}
          </button>
        )}
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold text-emerald-800 ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleSubmitPage}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Submit Campus Page Application
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Student-created pages remain pending until reviewed and approved by a SKOOL GRID Admin.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.pageName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Page Name (e.g. SICT Robotics Club)"
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.username}
              value={handle}
              onChange={(e) => setHandle(sanitizeHandleInput(e.target.value))}
              placeholder="Handle (e.g. sict_robotics)"
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {PAGE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={2}
            required
            maxLength={FIELD_LIMITS.pageDescription}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your campus group, mission, and what announcements you will share..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />

          <input
            type="text"
            maxLength={FIELD_LIMITS.url}
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="Optional logo image URL"
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit for Admin Approval'}
            </button>
          </div>
        </form>
      )}

      {myPendingPages.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Pending Admin Approval
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myPendingPages.map((pg) => (
              <div
                key={pg.id}
                className="bg-white border border-amber-200 rounded-lg p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{pg.name}</p>
                  <p className="text-xs text-slate-500 font-mono truncate">
                    @{pg.handle} · {pg.category}
                  </p>
                </div>
                <span className="text-xs font-semibold text-amber-700 shrink-0">Pending</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {approvedPages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <Flag className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">No approved Campus Pages yet</p>
          <p className="text-xs text-slate-500">
            Create a page above or ask an Admin to seed Campus Wave and FUTMINNA IEEE.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {approvedPages.map((pg) => {
            const isFollowing = followedPageIds.has(pg.id);
            return (
              <div
                key={pg.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <AvatarBadge name={pg.name} src={pg.avatarUrl} size="lg" tone="violet" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{pg.name}</h3>
                        {pg.verifiedTick && <VerifiedBadge title="Verified Campus Page" />}
                      </div>
                      <p className="text-xs font-mono text-slate-500 truncate">@{pg.handle}</p>
                      <p className="text-xs text-emerald-800 font-medium mt-0.5">{pg.category}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void onToggleFollow({
                        type: 'page',
                        id: pg.id,
                        name: pg.name,
                        handle: pg.handle,
                      })
                    }
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      isFollowing
                        ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                        : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        Following
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        Follow
                      </>
                    )}
                  </button>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{pg.description}</p>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                  <span>Managed by @{pg.ownerHandle || 'campus_lead'}</span>
                  <span>{pg.followersCount || 0} followers</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
