import { type PageColour } from "../../../lib/store";
import { READING_STATUS } from "../constants";
import { RsvpReader } from "../rsvp-reader";
import { ExpandableTabs, type Tab } from "../../ui/expandable-tabs";
import { useEffect, useMemo, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import {
  BackgroundControlsContent,
  BackgroundControlsIcon,
} from "./background-controls";
import { PageControlsContent, PageControlsIcon } from "./page-controls";
import { PanelToggle } from "./panel-toggle";
import { SettingsControls } from "./settings-controls";
import { TTSControlsContent, TTSControlsIcon } from "./tts-controls";
import { ZoomControlsContent, ZoomControlsIcon } from "./zoom-controls";
import {
  BookmarkControls,
  PinDropHint,
  type BookmarkControlsProps,
} from "./bookmark-controls";

const BottomToolbar = ({
  pageNumberInView,
  currentReadingSpeed,
  readingStatus,
  startWordByWordHighlighting,
  handleReadingSpeedChange,
  resumeReading,
  stopReading,
  pauseReading,
  skipSentence,
  skipToPreviousSentence,
  totalPages,
  onZoomChange,
  onPageChange,
  currentZoom,
  reflowed,
  pageColour,
  pageColourChangeHandler,
  followAlongEnabled,
  toggleFollowAlong,
  bookmarks,
  onCancelPinDrop,
  showPanelToggle = true,
}: {
  pageNumberInView: number;
  currentReadingSpeed: number;
  readingStatus: READING_STATUS;
  handleReadingSpeedChange: () => Promise<void>;
  resumeReading: () => void;
  stopReading: () => void;
  pauseReading: () => void;
  skipSentence: () => void;
  skipToPreviousSentence: () => void;
  startWordByWordHighlighting: (isContinueReading: boolean) => Promise<void>;
  totalPages: number;
  onZoomChange: (zoom: number) => void;
  onPageChange: (page: number) => void;
  currentZoom: number | null;
  reflowed: boolean;
  pageColour: PageColour;
  pageColourChangeHandler: (colour: PageColour) => void;
  followAlongEnabled: boolean;
  toggleFollowAlong: () => void;
  bookmarks?: BookmarkControlsProps;
  onCancelPinDrop?: () => void;
  showPanelToggle?: boolean;
}) => {
  const [pageNumber, setPageNumber] = useState(1);

  useEffect(() => {
    setPageNumber(pageNumberInView);
  }, [pageNumberInView]);

  const debouncedHandlePageChange = useDebouncedCallback(
    (page: number) => onPageChange(page),
    500,
  );

  const tabs: Tab[] = useMemo(() => {
    const pageTab: Tab = {
      children: (
        <PageControlsContent
          debouncedHandlePageChange={debouncedHandlePageChange}
          pageNumber={pageNumber}
          setPageNumber={setPageNumber}
          totalPages={totalPages}
        />
      ),
      icon: (
        <PageControlsIcon
          pageNumberInView={pageNumberInView}
          totalPages={totalPages}
        />
      ),
      clickOutsideToClose: true,
    };

    return [
      pageTab,
      ...(bookmarks
        ? [
            {
              children: null,
              icon: (panel) => <BookmarkControls {...bookmarks} {...panel} />,
              clickOutsideToClose: true,
            } satisfies Tab,
          ]
        : []),
      {
        children: (
          <ZoomControlsContent
            currentZoom={currentZoom}
            onZoomChange={onZoomChange}
          />
        ),
        icon: <ZoomControlsIcon reflowed={reflowed} />,
        clickOutsideToClose: true,
      },
      {
        children: (
          <TTSControlsContent
            currentReadingSpeed={currentReadingSpeed}
            readingStatus={readingStatus}
            startWordByWordHighlighting={startWordByWordHighlighting}
            handleReadingSpeedChange={handleReadingSpeedChange}
            resumeReading={resumeReading}
            stopReading={stopReading}
            pauseReading={pauseReading}
            skipSentence={skipSentence}
            skipToPreviousSentence={skipToPreviousSentence}
            followAlongEnabled={followAlongEnabled}
            toggleFollowAlong={toggleFollowAlong}
          />
        ),
        icon: <TTSControlsIcon />,
        clickOutsideToClose: readingStatus === READING_STATUS.IDLE,
      },
      {
        children: (
          <BackgroundControlsContent
            pageColour={pageColour}
            pageColourChangeHandler={pageColourChangeHandler}
          />
        ),
        icon: <BackgroundControlsIcon pageColour={pageColour} />,
        clickOutsideToClose: true,
      },
      {
        children: null,
        icon: (panel) => <SettingsControls {...panel} />,
        clickOutsideToClose: true,
      },
      ...(showPanelToggle
        ? [
            {
              children: null,
              icon: <PanelToggle />,
              clickOutsideToClose: false,
            },
          ]
        : []),
    ];
  }, [
    pageNumber,
    pageNumberInView,
    currentZoom,
    reflowed,
    currentReadingSpeed,
    readingStatus,
    pageColour,
    followAlongEnabled,
    debouncedHandlePageChange,
    totalPages,
    onZoomChange,
    startWordByWordHighlighting,
    handleReadingSpeedChange,
    resumeReading,
    stopReading,
    pauseReading,
    skipSentence,
    skipToPreviousSentence,
    toggleFollowAlong,
    pageColourChangeHandler,
    bookmarks,
    showPanelToggle,
  ]);

  return (
    <div
      data-reader-overlay=""
      className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 flex -translate-x-1/2 flex-col items-center"
    >
      <RsvpReader pageNumber={pageNumberInView} pageCount={totalPages} />
      {bookmarks?.droppingPin && onCancelPinDrop && (
        <PinDropHint onCancel={onCancelPinDrop} />
      )}
      <ExpandableTabs tabs={tabs} />
    </div>
  );
};

export default BottomToolbar;
