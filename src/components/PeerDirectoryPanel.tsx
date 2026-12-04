import React, { useMemo, useState } from 'react';
import { MessageSquare, Search, UserCheck, UserPlus } from 'lucide-react';
import { FollowRelation, UserProfile } from '../types/skoolgrid';
import { deriveUsernameFromEmail } from '../utils/validation';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';

interface PeerDirectoryPanelProps {
  currentUser: UserProfile;
  users: UserProfile[];
  follows: FollowRelation[];
  initialQuery?: string;
  onToggleFollow: (target: {
    type: 'user' | 'page';
    id: string;
    name: string;
    handle: string;
  }) => Promise<void>;
  onStartDirectChat: (peer: UserProfile) => void;
}

export const PeerDirectoryPanel: React.FC<PeerDirectoryPanelProps> = ({
  currentUser,
  users,
  follows,
  initialQuery = '',
  onToggleFollow,
  onStartDirectChat,
}) => {
  const [queryText, setQueryText] = useState(initialQuery);
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'staff'>('all');

  const followedUserIds = new Set(
    follows.filter((f) => f.targetType === 'user').map((f) => f.targetId)
  );

  const filteredPeers = useMemo(() => {
    const q = queryText.trim().toLowerCase().replace(/^@/, '');
    return users.filter((u) => {
      if (u.suspended) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      const uname = (u.username || deriveUsernameFromEmail(u.emailDomain, u.displayName)).toLowerCase();
      return (
        uname.includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q) ||
        (u.academicId || '').toLowerCase().includes(q)
      );
    });
  }, [users, queryText, roleFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Campus Directory & @Username Lookup</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Search classmates and lecturers by their email-derived @username handle to follow or message directly.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Everyone' },
                { id: 'student', label: 'Students' },
                { id: 'staff', label: 'Lecturers' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRoleFilter(r.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  roleFilter === r.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Lookup @username (e.g. @enyiadiubt251133, @amina_abdullahi), name, or department..."
            className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
      </div>

      {filteredPeers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          No campus profiles matched "{queryText}". Try another @username or department.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPeers.map((peer) => {
            const isSelf = peer.uid === currentUser.uid;
            const handle = peer.username || deriveUsernameFromEmail('', peer.displayName);
            const isFollowing = followedUserIds.has(peer.uid);
            const hasPurpleTick = Boolean(peer.verifiedTick || (peer.role === 'staff' && peer.verified));

            return (
              <div
                key={peer.uid}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <AvatarBadge
                      name={peer.displayName}
                      src={peer.photoUrl}
                      tone={peer.role === 'staff' ? 'emerald' : 'slate'}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {peer.displayName}
                        </p>
                        {hasPurpleTick && <VerifiedBadge title="Verified Campus Member" />}
                      </div>
                      <p className="text-xs font-mono text-emerald-800 truncate">@{handle}</p>
                      <p className="text-xs text-slate-500 mt-1 truncate">
                        {peer.role === 'staff'
                          ? 'Lecturer'
                          : peer.currentLevel || 'Student'}{' '}
                        · {peer.department || 'FUTMINNA'}
                      </p>
                      {peer.bio && (
                        <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{peer.bio}</p>
                      )}
                    </div>
                  </div>
                </div>

                {!isSelf && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onStartDirectChat(peer)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Message
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void onToggleFollow({
                          type: 'user',
                          id: peer.uid,
                          name: peer.displayName,
                          handle,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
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
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
