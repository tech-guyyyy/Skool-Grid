import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Bookmark,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  Pin,
  Repeat2,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { db } from '../firebase';
import {
  CampusPage,
  FeedCategory,
  FeedPost,
  FollowRelation,
  PostComment,
  UserProfile,
} from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, FIELD_LIMITS, isSafeHttpUrl } from '../utils/validation';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';

type FeedFilter = 'all' | 'following' | 'announcement' | 'opportunity' | 'event_tutorial';

interface CampusFeedPanelProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  posts: FeedPost[];
  pages: CampusPage[];
  follows: FollowRelation[];
  onToggleFollow: (target: {
    type: 'user' | 'page';
    id: string;
    name: string;
    handle: string;
  }) => Promise<void>;
  onSelectUserHandle?: (handle: string) => void;
  /** Optional demo mode hooks; if omitted, interacts directly with live Firestore */
  demoHandlers?: {
    onCreatePost: (post: Omit<FeedPost, 'id' | 'createdAt' | 'updatedAt'>) => void;
    onToggleLike: (postId: string) => void;
    onToggleRepost: (postId: string) => void;
    onAddComment: (postId: string, text: string) => void;
    onDeletePost?: (postId: string) => void;
    likedPostIds: Set<string>;
    repostedPostIds: Set<string>;
    commentsByPost: Record<string, PostComment[]>;
  };
}

const CATEGORY_LABELS: Record<FeedCategory, string> = {
  general: 'Campus Feed',
  announcement: 'Announcement',
  opportunity: 'Opportunity',
  academic: 'Academic Notice',
  event: 'Campus Event',
  tutorial: 'Peer Tutorial',
};

const PRESET_CAMPUS_IMAGES = [
  {
    label: 'Campus Lecture Hall',
    url: '/src/assets/images/hero_campus_hall_1796382828380.jpg',
  },
  {
    label: 'Robotics & IEEE Lab',
    url: '/src/assets/images/futminna_ieee_robotics_1796387667085.jpg',
  },
  {
    label: 'Peer Study Tutorial',
    url: '/src/assets/images/campus_tutorial_session_1796387667792.jpg',
  },
  {
    label: 'Campus Wave Live',
    url: '/src/assets/images/campus_wave_event_1796387666494.jpg',
  },
];

export const CampusFeedPanel: React.FC<CampusFeedPanelProps> = ({
  currentUser,
  isAdmin,
  posts,
  pages,
  follows,
  onToggleFollow,
  onSelectUserHandle,
  demoHandlers,
}) => {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [postText, setPostText] = useState('');
  const [postCategory, setPostCategory] = useState<FeedCategory>('general');
  const [postAsPageId, setPostAsPageId] = useState<string>('self');
  const [showMediaInputs, setShowMediaInputs] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [posting, setPosting] = useState(false);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [commentInput, setCommentInput] = useState('');
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const ownedApprovedPages = pages.filter(
    (p) => p.status === 'approved' && (p.ownerId === currentUser.uid || isAdmin)
  );
  const followedKeys = new Set(follows.map((f) => `${f.targetType}:${f.targetId}`));

  // Live comments subscription for expanded post (when running against Firestore)
  useEffect(() => {
    if (demoHandlers || !openCommentsPostId) return;
    const cPath = `posts/${openCommentsPostId}/comments`;
    const unsub = onSnapshot(
      query(collection(db, 'posts', openCommentsPostId, 'comments'), orderBy('createdAt', 'asc')),
      (snap) => {
        setCommentsByPost((prev) => ({
          ...prev,
          [openCommentsPostId]: snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PostComment, 'id'>),
          })),
        }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, cPath)
    );
    return () => unsub();
  }, [openCommentsPostId, demoHandlers]);

  const effectiveLikes = demoHandlers ? demoHandlers.likedPostIds : likedIds;
  const effectiveReposts = demoHandlers ? demoHandlers.repostedPostIds : repostedIds;
  const effectiveComments = demoHandlers ? demoHandlers.commentsByPost : commentsByPost;

  const filteredPosts = posts.filter((p) => {
    if (filter === 'following') {
      return (
        p.ownerUid === currentUser.uid ||
        followedKeys.has(`${p.authorType}:${p.authorId}`)
      );
    }
    if (filter === 'announcement') return p.category === 'announcement';
    if (filter === 'opportunity') return p.category === 'opportunity';
    if (filter === 'event_tutorial') return p.category === 'event' || p.category === 'tutorial';
    return true;
  });

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanText = clampStr(postText, FIELD_LIMITS.postText);
    if (!cleanText || currentUser.suspended || currentUser.muted) return;

    const selectedPage =
      postAsPageId !== 'self'
        ? ownedApprovedPages.find((pg) => pg.id === postAsPageId) || null
        : null;

    const safeImg = isSafeHttpUrl(imageUrl) ? clampStr(imageUrl, FIELD_LIMITS.url) : '';
    const safeLink = isSafeHttpUrl(linkUrl) ? clampStr(linkUrl, FIELD_LIMITS.url) : '';

    const payload: Omit<FeedPost, 'id' | 'createdAt' | 'updatedAt'> = {
      authorType: selectedPage ? 'page' : 'user',
      authorId: selectedPage ? selectedPage.id : currentUser.uid,
      ownerUid: currentUser.uid,
      authorName: selectedPage
        ? selectedPage.name
        : clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
      authorHandle: selectedPage
        ? selectedPage.handle
        : currentUser.username || 'futminna_student',
      ...(selectedPage?.avatarUrl
        ? { authorAvatarUrl: selectedPage.avatarUrl }
        : currentUser.photoUrl
        ? { authorAvatarUrl: currentUser.photoUrl }
        : {}),
      authorRole: selectedPage
        ? 'page'
        : isAdmin
        ? 'admin'
        : currentUser.role,
      verifiedTick: selectedPage
        ? selectedPage.verifiedTick
        : Boolean(currentUser.verifiedTick || isAdmin),
      category: postCategory,
      text: cleanText,
      ...(safeImg ? { imageUrl: safeImg } : {}),
      ...(safeLink
        ? {
            linkUrl: safeLink,
            linkLabel: clampStr(linkLabel || 'View Details', 100),
          }
        : {}),
      likesCount: 0,
      commentsCount: 0,
      repostsCount: 0,
      pinned: false,
    };

    if (demoHandlers) {
      demoHandlers.onCreatePost(payload);
      setPostText('');
      setImageUrl('');
      setLinkUrl('');
      setLinkLabel('');
      setShowMediaInputs(false);
      return;
    }

    setPosting(true);
    try {
      await addDoc(collection(db, 'posts'), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPostText('');
      setImageUrl('');
      setLinkUrl('');
      setLinkLabel('');
      setShowMediaInputs(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'posts');
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (post: FeedPost) => {
    if (demoHandlers) {
      demoHandlers.onToggleLike(post.id);
      return;
    }
    const alreadyLiked = likedIds.has(post.id);
    const likeRef = doc(db, 'posts', post.id, 'likes', currentUser.uid);
    const postRef = doc(db, 'posts', post.id);
    try {
      if (alreadyLiked) {
        await deleteDoc(likeRef);
        await updateDoc(postRef, {
          likesCount: Math.max(0, post.likesCount - 1),
          updatedAt: serverTimestamp(),
        });
        setLikedIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
      } else {
        await setDoc(likeRef, {
          uid: currentUser.uid,
          postId: post.id,
          createdAt: serverTimestamp(),
        });
        await updateDoc(postRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        setLikedIds((prev) => new Set(prev).add(post.id));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes/${currentUser.uid}`);
    }
  };

  const handleToggleRepost = async (post: FeedPost) => {
    if (demoHandlers) {
      demoHandlers.onToggleRepost(post.id);
      return;
    }
    const alreadyReposted = repostedIds.has(post.id);
    if (alreadyReposted) return;
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        repostsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setRepostedIds((prev) => new Set(prev).add(post.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const handleSubmitComment = async (e: React.FormEvent, post: FeedPost) => {
    e.preventDefault();
    const clean = clampStr(commentInput, FIELD_LIMITS.commentText);
    if (!clean || currentUser.muted || currentUser.suspended) return;

    if (demoHandlers) {
      demoHandlers.onAddComment(post.id, clean);
      setCommentInput('');
      return;
    }

    try {
      await addDoc(collection(db, 'posts', post.id, 'comments'), {
        postId: post.id,
        authorId: currentUser.uid,
        authorName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
        authorHandle: currentUser.username || 'futminna_user',
        verifiedTick: Boolean(currentUser.verifiedTick || isAdmin),
        text: clean,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setCommentInput('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments`);
    }
  };

  const handleDeletePost = async (post: FeedPost) => {
    if (demoHandlers?.onDeletePost) {
      demoHandlers.onDeletePost(post.id);
      return;
    }
    try {
      await deleteDoc(doc(db, 'posts', post.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
    }
  };

  const handleTogglePin = async (post: FeedPost) => {
    if (demoHandlers || !isAdmin) return;
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        pinned: !post.pinned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const formatTimestamp = (p: FeedPost) => {
    if (!p.createdAt?.toDate) return 'Just now';
    const d = p.createdAt.toDate();
    const diffMins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return `${diffHrs}h`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Twitter-style Sticky Timeline Tabs */}
      <div className="border-b border-slate-200 px-3 pt-2 flex items-center gap-1 overflow-x-auto bg-white">
        {(
          [
            { id: 'all', label: 'For You' },
            { id: 'following', label: 'Following' },
            { id: 'announcement', label: 'Announcements' },
            { id: 'opportunity', label: 'Opportunities' },
            { id: 'event_tutorial', label: 'Events & Tutorials' },
          ] as { id: FeedFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              filter === tab.id
                ? 'border-emerald-700 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Inline Twitter-style Post Composer */}
      {!currentUser.suspended && !currentUser.muted && (
        <form onSubmit={handlePublishPost} className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex gap-3">
            <AvatarBadge
              name={currentUser.displayName}
              src={currentUser.photoUrl}
              tone={currentUser.role === 'staff' ? 'emerald' : 'slate'}
            />
            <div className="flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={postCategory}
                  onChange={(e) => setPostCategory(e.target.value as FeedCategory)}
                  className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
                >
                  <option value="general">General Campus Post</option>
                  <option value="announcement">General Announcement</option>
                  <option value="opportunity">Opportunity / Scholarship / Tech</option>
                  <option value="academic">Academic Update</option>
                </select>

                {ownedApprovedPages.length > 0 && (
                  <select
                    value={postAsPageId}
                    onChange={(e) => setPostAsPageId(e.target.value)}
                    className="px-2.5 py-1 text-xs font-medium border border-violet-200 rounded-lg bg-violet-50/70 text-violet-900"
                  >
                    <option value="self">
                      Post as @{currentUser.username || 'me'}
                    </option>
                    {ownedApprovedPages.map((pg) => (
                      <option key={pg.id} value={pg.id}>
                        Post as {pg.name} (@{pg.handle})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.postText}
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                placeholder="Share a campus update, internship opportunity, announcement, or study tip..."
                className="w-full text-sm text-slate-900 placeholder:text-slate-400 resize-none focus:outline-none"
              />

              {showMediaInputs && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500 mr-1">
                      Quick campus photos:
                    </span>
                    {PRESET_CAMPUS_IMAGES.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setImageUrl(preset.url)}
                        className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded hover:border-emerald-600 text-slate-700"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.url}
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Image URL (https://... or /src/assets/images/...)"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="url"
                      maxLength={FIELD_LIMITS.url}
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="Attachment / registration link (optional)"
                      className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={linkLabel}
                      onChange={(e) => setLinkLabel(e.target.value)}
                      placeholder="Link button label (e.g. Apply Now)"
                      className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMediaInputs((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors"
                  >
                    <ImageIcon className="w-4 h-4" />
                    Photo / Link
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={posting || !postText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {posting ? 'Posting...' : 'Post'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Timeline Feed Stream */}
      {filteredPosts.length === 0 ? (
        <div className="p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">No posts in this feed view yet</p>
          <p className="text-xs text-slate-500">
            {filter === 'following'
              ? 'Follow classmates, lecturers, or Campus Pages like Campus Wave and FUTMINNA IEEE to build your timeline.'
              : 'Be the first to share a campus announcement or opportunity above.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {filteredPosts.map((post) => {
            const isLiked = effectiveLikes.has(post.id);
            const isReposted = effectiveReposts.has(post.id);
            const isBookmarked = bookmarkedIds.has(post.id);
            const isOwner = post.ownerUid === currentUser.uid;
            const isSelfAuthor =
              post.authorType === 'user' && post.authorId === currentUser.uid;
            const isFollowing = followedKeys.has(`${post.authorType}:${post.authorId}`);
            const postComments = effectiveComments[post.id] || [];
            const commentsExpanded = openCommentsPostId === post.id;

            return (
              <article
                key={post.id}
                className="p-4 sm:p-5 hover:bg-slate-50/60 transition-colors"
              >
                {post.pinned && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-700 mb-2 ml-12">
                    <Pin className="w-3 h-3" />
                    <span>Pinned Campus Broadcast</span>
                  </div>
                )}

                <div className="flex gap-3">
                  <AvatarBadge
                    name={post.authorName}
                    src={post.authorAvatarUrl}
                    tone={
                      post.authorType === 'page'
                        ? 'violet'
                        : post.authorRole === 'staff'
                        ? 'emerald'
                        : 'slate'
                    }
                  />

                  <div className="flex-1 min-w-0 space-y-2">
                    {/* Header Row: Name + Purple Tick + @handle + Timestamp + Category */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {post.authorName}
                          </span>
                          {post.verifiedTick && (
                            <VerifiedBadge
                              title={
                                post.authorType === 'page'
                                  ? 'Verified FUTMINNA Page'
                                  : 'Verified Account'
                              }
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectUserHandle?.(post.authorHandle)}
                            className="text-xs font-mono text-slate-500 hover:text-emerald-800 truncate"
                          >
                            @{post.authorHandle}
                          </button>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {formatTimestamp(post)}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-medium text-emerald-800">
                            {CATEGORY_LABELS[post.category]}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isSelfAuthor && (
                          <button
                            type="button"
                            onClick={() =>
                              void onToggleFollow({
                                type: post.authorType,
                                id: post.authorId,
                                name: post.authorName,
                                handle: post.authorHandle,
                              })
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                              isFollowing
                                ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                                : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                            }`}
                          >
                            {isFollowing ? (
                              <>
                                <UserCheck className="w-3 h-3" />
                                Following
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3 h-3" />
                                Follow
                              </>
                            )}
                          </button>
                        )}
                        {isAdmin && !demoHandlers && (
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(post)}
                            title={post.pinned ? 'Unpin post' : 'Pin post'}
                            className="p-1 text-slate-400 hover:text-violet-700"
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(isOwner || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(post)}
                            title="Delete post"
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Post Body */}
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {post.text}
                    </p>

                    {/* Post Image Media */}
                    {post.imageUrl && !failedImages.has(post.id) && (
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-[340px]">
                        <img
                          src={post.imageUrl}
                          alt={`${post.authorName} post attachment`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => new Set(prev).add(post.id))
                          }
                          className="w-full h-full max-h-[340px] object-cover"
                        />
                      </div>
                    )}

                    {/* External / Opportunity Link Card */}
                    {post.linkUrl && isSafeHttpUrl(post.linkUrl) && (
                      <a
                        href={post.linkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Link2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {post.linkLabel || post.linkUrl}
                          </span>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      </a>
                    )}

                    {/* Twitter-style Action Bar */}
                    <div className="flex items-center justify-between pt-1.5 max-w-md text-xs text-slate-500">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCommentsPostId(commentsExpanded ? null : post.id)
                        }
                        className={`inline-flex items-center gap-1.5 py-1 px-2 -ml-2 rounded-lg hover:bg-emerald-50 hover:text-emerald-800 transition-colors tabular-nums ${
                          commentsExpanded ? 'text-emerald-800 font-semibold' : ''
                        }`}
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>{post.commentsCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleRepost(post)}
                        className={`inline-flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-emerald-50 hover:text-emerald-700 transition-colors tabular-nums ${
                          isReposted ? 'text-emerald-700 font-semibold' : ''
                        }`}
                      >
                        <Repeat2 className="w-4 h-4" />
                        <span>{post.repostsCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleLike(post)}
                        className={`inline-flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-rose-50 hover:text-rose-600 transition-colors tabular-nums ${
                          isLiked ? 'text-rose-600 font-semibold' : ''
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-600' : ''}`} />
                        <span>{post.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setBookmarkedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(post.id)) next.delete(post.id);
                            else next.add(post.id);
                            return next;
                          })
                        }
                        className={`inline-flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-violet-50 hover:text-violet-700 transition-colors ${
                          isBookmarked ? 'text-violet-700' : ''
                        }`}
                        title="Bookmark post"
                      >
                        <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-violet-700' : ''}`} />
                      </button>
                    </div>

                    {/* Expandable Reply / Comment Thread */}
                    {commentsExpanded && (
                      <div className="pt-3 mt-2 border-t border-slate-100 space-y-3">
                        {postComments.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            No replies yet. Start the discussion below.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {postComments.map((c) => (
                              <div key={c.id} className="text-xs space-y-0.5 pl-3 border-l border-slate-200">
                                <div className="flex items-center gap-1">
                                  <span className="font-semibold text-slate-900">
                                    {c.authorName}
                                  </span>
                                  {c.verifiedTick && <VerifiedBadge />}
                                  <span className="font-mono text-slate-500">
                                    @{c.authorHandle}
                                  </span>
                                </div>
                                <p className="text-slate-700">{c.text}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {!currentUser.muted && !currentUser.suspended && (
                          <form
                            onSubmit={(e) => void handleSubmitComment(e, post)}
                            className="flex gap-2"
                          >
                            <input
                              type="text"
                              maxLength={FIELD_LIMITS.commentText}
                              value={commentInput}
                              onChange={(e) => setCommentInput(e.target.value)}
                              placeholder={`Reply to @${post.authorHandle}...`}
                              className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                            />
                            <button
                              type="submit"
                              disabled={!commentInput.trim()}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                            >
                              Reply
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
