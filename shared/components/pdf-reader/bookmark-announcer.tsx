export function BookmarkAnnouncer({
  announcement,
}: {
  announcement: { id: string; message: string } | null;
}) {
  return (
    <div className="sr-only" aria-live="polite" role="status">
      {announcement ? (
        <span key={announcement.id}>{announcement.message}</span>
      ) : null}
    </div>
  );
}
