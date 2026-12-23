import { READING_STATUS } from "@/components/pdf-reader/constants";
import { SpeakAlong } from "@/components/pdf-reader/speak-along";
import SidebarDrawer from "@/components/workspace/sidebar-drawer";
import { RsvpReader } from "@uxie/shared/components/pdf-reader/rsvp-reader";
import {
  BackgroundControlsContent,
  BackgroundControlsIcon,
} from "@uxie/shared/components/pdf-reader/toolbar/background-controls";
import {
  PageControlsContent,
  PageControlsIcon,
} from "@uxie/shared/components/pdf-reader/toolbar/page-controls";
import { PanelToggle } from "@uxie/shared/components/pdf-reader/toolbar/panel-toggle";
import {
  BookmarkControls,
  PinDropHint,
  type BookmarkControlsProps,
} from "@uxie/shared/components/pdf-reader/toolbar/bookmark-controls";
import { SettingsControls } from "@uxie/shared/components/pdf-reader/toolbar/settings-controls";
import {
  TTSControlsContent,
  TTSControlsIcon,
} from "@uxie/shared/components/pdf-reader/toolbar/tts-controls";
import {
  ZoomControlsContent,
  ZoomControlsIcon,
} from "@uxie/shared/components/pdf-reader/toolbar/zoom-controls";
import {
  ExpandableTabs,
  type Tab,
} from "@uxie/shared/components/ui/expandable-tabs";
import { SMALL_SCREEN_QUERY } from "@uxie/shared/lib/constants";
import { type PageColour } from "@uxie/shared/lib/store";
import { useEffect, useMemo, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { useMediaQuery } from "usehooks-ts";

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
}) => {
  const [pageNumber, setPageNumber] = useState(1);

  const isSmallScreen = useMediaQuery(SMALL_SCREEN_QUERY);

  useEffect(() => {
    setPageNumber(pageNumberInView);
  }, [pageNumberInView]);

  const debouncedHandlePageChange = useDebouncedCallback(
    (page: number) => onPageChange(page),
    500,
  );

  const tabs: Tab[] = useMemo(() => {
    return [
      {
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
      },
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
      ...(!isSmallScreen
        ? [
            {
              children: null,
              icon: <PanelToggle />,
              clickOutsideToClose: false,
            },
          ]
        : []),
      ...(isSmallScreen
        ? [
            {
              children: null,
              icon: (
                <div className="md:hidden">
                  <SidebarDrawer />
                </div>
              ),
              clickOutsideToClose: false,
            },
          ]
        : []),
    ];
  }, [
    isSmallScreen,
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
  ]);

  return (
    <div
      data-reader-overlay=""
      className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 flex -translate-x-1/2 flex-col items-center"
    >
      <SpeakAlong pageNumber={pageNumberInView} pageCount={totalPages} />
      <RsvpReader pageNumber={pageNumberInView} pageCount={totalPages} />
      {bookmarks?.droppingPin && onCancelPinDrop && (
        <PinDropHint onCancel={onCancelPinDrop} />
      )}
      <ExpandableTabs tabs={tabs} />
    </div>
  );
};

export default BottomToolbar;
