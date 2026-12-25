import { useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, useWindowDimensions } from "react-native";
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Text, View } from "@tamagui/core";

import {
  IconCalendar,
  IconChevronD,
  IconChevronL,
  IconChevronR,
  IconX,
} from "@/ui/components/icons";
import { BottomSheet, Btn, IconBtn } from "@/ui/components/foundation";
import { usePalette } from "@/ui/theme/ColourMode";
import { currentLanguage, localeOf, t } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";

/** A Monday, so the seven days from it are the calendar's columns. */
const weekdayLetters = () =>
  Array.from({ length: 7 }, (_, day) =>
    new Date(Date.UTC(2024, 0, 1 + day)).toLocaleDateString(
      localeOf(currentLanguage()),
      { weekday: "narrow", timeZone: "UTC" },
    ),
  );
const monthNames = () =>
  Array.from({ length: 12 }, (_, month) =>
    new Date(Date.UTC(2024, month, 1)).toLocaleDateString(
      localeOf(currentLanguage()),
      { month: "long", timeZone: "UTC" },
    ),
  );
/**
 * The locale a date is shown in: the one asked for, or the app's language.
 * English keeps the phone's own locale, as it always has.
 */
const dateLocale = (locale?: string) =>
  locale ??
  (currentLanguage() === "en" ? undefined : localeOf(currentLanguage()));

type CalendarMode = "days" | "months" | "years";

/** Earliest date the Android picker offers when a caller sets only a maximum. */
const ANDROID_EARLIEST_DATE = new Date(1900, 0, 1, 12);

function validIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function firstOfMonthISO(dayIso: string): string {
  return `${dayIso.slice(0, 7)}-01`;
}

function addMonthsISO(monthIso: string, delta: number): string {
  const [year, month] = monthIso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function monthGrid(monthIso: string): (string | null)[] {
  const [year, month] = monthIso.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leading = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = new Array(leading).fill(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(
      `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    );
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function formatDisplayDate(value: string, locale?: string): string {
  if (!validIsoDay(value)) return t("date.select");
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(
    dateLocale(locale),
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    },
  );
}

function nativeDate(value: string, fallback: string): Date {
  const day = validIsoDay(value) ? value : fallback;
  const [year, month, date] = day.split("-").map(Number);
  // Noon prevents a daylight-saving boundary changing the calendar day.
  return new Date(year, month - 1, date, 12);
}

function nativeDateToIso(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export type DateCalendarModalProps = {
  visible: boolean;
  selectedDate: string;
  onSelectDate: (dayIso: string) => void;
  onClose: () => void;
  minimumDate?: string;
  maximumDate?: string;
  allowClear?: boolean;
  onClear?: () => void;
  label?: string;
  testID?: string;
};

/** Shared, JS-only date calendar extracted from Fuel. Month and year labels are
 * direct selectors, avoiding hundreds of swipes for dates of birth. */
export function DateCalendarModal({
  visible,
  selectedDate,
  onSelectDate,
  onClose,
  minimumDate,
  maximumDate,
  allowClear = false,
  onClear,
  label,
  testID = "date-calendar-modal",
}: DateCalendarModalProps) {
  useT();
  const anchor = validIsoDay(selectedDate)
    ? selectedDate
    : maximumDate && validIsoDay(maximumDate)
      ? maximumDate
      : todayIso();
  const [viewMonth, setViewMonth] = useState(() => firstOfMonthISO(anchor));
  const [mode, setMode] = useState<CalendarMode>("days");

  useEffect(() => {
    if (!visible) return;
    setViewMonth(firstOfMonthISO(anchor));
    setMode("days");
  }, [visible, anchor]);

  const months = monthNames();
  const cells = useMemo(() => monthGrid(viewMonth), [viewMonth]);
  const viewYear = Number(viewMonth.slice(0, 4));
  const viewMonthNumber = Number(viewMonth.slice(5, 7));
  const yearBlockStart = Math.floor(viewYear / 12) * 12;
  const minMonth = minimumDate ? firstOfMonthISO(minimumDate) : null;
  const maxMonth = maximumDate ? firstOfMonthISO(maximumDate) : null;
  const canGoPrevious = minMonth === null || viewMonth > minMonth;
  const canGoNext = maxMonth === null || viewMonth < maxMonth;

  const move = (delta: number) => {
    if (mode === "years") {
      setViewMonth((current) => addMonthsISO(current, delta * 12 * 12));
    } else if (mode === "months") {
      setViewMonth((current) => addMonthsISO(current, delta * 12));
    } else {
      setViewMonth((current) => addMonthsISO(current, delta));
    }
  };

  const { color, pick } = usePalette();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      testID={testID}
    >
      <Pressable
        onPress={onClose}
        accessibilityLabel={t("date.dismiss")}
        style={{
          flex: 1,
          backgroundColor: pick("rgba(0,0,0,0.7)", color.$scrim),
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
        testID={`${testID}-backdrop`}
      >
        <Pressable
          onPress={() => undefined}
          style={{ width: "100%", maxWidth: 340 }}
        >
          <View
            backgroundColor="$surface"
            borderColor="$border2"
            borderWidth={1}
            borderRadius={20}
            padding={20}
          >
            <Text
              fontFamily="$display"
              fontSize={11}
              fontWeight="600"
              letterSpacing={1.2}
              textTransform="uppercase"
              color="$text3"
              marginBottom={10}
              accessibilityRole="header"
            >
              {label ?? t("date.choose")}
            </Text>
            <View
              flexDirection="row"
              alignItems="center"
              justifyContent="space-between"
              marginBottom={16}
            >
              <IconBtn
                icon={<IconChevronL size={16} />}
                tone="ghost"
                size={32}
                disabled={mode === "days" && !canGoPrevious}
                onPress={() => move(-1)}
                testID={`${testID}-prev-month`}
                accessibilityLabel={
                  mode === "years"
                    ? t("date.previousYears")
                    : mode === "months"
                      ? t("date.previousYear")
                      : t("date.previousMonth")
                }
              />
              <View flexDirection="row" alignItems="center" gap={4}>
                <Pressable
                  onPress={() => setMode("months")}
                  accessibilityRole="button"
                  accessibilityLabel={t("date.chooseMonth")}
                  testID={`${testID}-month-selector`}
                >
                  <Text
                    fontFamily="$display"
                    fontWeight="700"
                    fontSize={15}
                    color="$text"
                  >
                    {months[viewMonthNumber - 1]}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMode("years")}
                  accessibilityRole="button"
                  accessibilityLabel={t("date.chooseYear")}
                  testID={`${testID}-year-selector`}
                >
                  <Text
                    fontFamily="$display"
                    fontWeight="700"
                    fontSize={15}
                    color="$primaryText"
                    testID={`${testID}-month-label`}
                  >
                    {mode === "years"
                      ? `${yearBlockStart}–${yearBlockStart + 11}`
                      : viewYear}
                  </Text>
                </Pressable>
              </View>
              <IconBtn
                icon={<IconChevronR size={16} />}
                tone="ghost"
                size={32}
                disabled={mode === "days" && !canGoNext}
                onPress={() => move(1)}
                testID={`${testID}-next-month`}
                accessibilityLabel={
                  mode === "years"
                    ? t("date.nextYears")
                    : mode === "months"
                      ? t("date.nextYear")
                      : t("date.nextMonth")
                }
              />
              <View position="absolute" top={-4} right={-4}>
                <IconBtn
                  icon={<IconX size={16} />}
                  tone="ghost"
                  size={28}
                  onPress={onClose}
                  testID={`${testID}-close`}
                  accessibilityLabel={t("close")}
                />
              </View>
            </View>

            {mode === "years" ? (
              <View flexDirection="row" flexWrap="wrap">
                {Array.from(
                  { length: 12 },
                  (_, index) => yearBlockStart + index,
                ).map((year) => {
                  const disabled =
                    (minimumDate
                      ? year < Number(minimumDate.slice(0, 4))
                      : false) ||
                    (maximumDate
                      ? year > Number(maximumDate.slice(0, 4))
                      : false);
                  return (
                    <Pressable
                      key={year}
                      disabled={disabled}
                      onPress={() => {
                        setViewMonth(
                          `${year}-${String(viewMonthNumber).padStart(2, "0")}-01`,
                        );
                        setMode("months");
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={String(year)}
                      accessibilityState={{
                        disabled,
                        selected: year === viewYear,
                      }}
                      testID={`${testID}-year-${year}`}
                      style={{
                        width: "33.333%",
                        paddingVertical: 12,
                        alignItems: "center",
                        opacity: disabled ? 0.3 : 1,
                      }}
                    >
                      <Text
                        color={year === viewYear ? "$primaryText" : "$text2"}
                        fontWeight={year === viewYear ? "700" : "500"}
                      >
                        {year}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : mode === "months" ? (
              <View flexDirection="row" flexWrap="wrap">
                {months.map((month, index) => {
                  const monthIso = `${viewYear}-${String(index + 1).padStart(2, "0")}-01`;
                  const disabled =
                    (minMonth !== null && monthIso < minMonth) ||
                    (maxMonth !== null && monthIso > maxMonth);
                  return (
                    <Pressable
                      key={month}
                      disabled={disabled}
                      onPress={() => {
                        setViewMonth(monthIso);
                        setMode("days");
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${month} ${viewYear}`}
                      accessibilityState={{
                        disabled,
                        selected: index + 1 === viewMonthNumber,
                      }}
                      testID={`${testID}-month-${index + 1}`}
                      style={{
                        width: "33.333%",
                        paddingVertical: 12,
                        alignItems: "center",
                        opacity: disabled ? 0.3 : 1,
                      }}
                    >
                      <Text
                        color={
                          index + 1 === viewMonthNumber
                            ? "$primaryText"
                            : "$text2"
                        }
                        fontWeight={
                          index + 1 === viewMonthNumber ? "700" : "500"
                        }
                      >
                        {month.slice(0, 3)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <>
                <View flexDirection="row" marginBottom={6}>
                  {weekdayLetters().map((letter, index) => (
                    <View
                      key={`weekday-${index}`}
                      width={`${100 / 7}%`}
                      alignItems="center"
                    >
                      <Text fontSize={11} fontWeight="600" color="$text3">
                        {letter}
                      </Text>
                    </View>
                  ))}
                </View>
                <View flexDirection="row" flexWrap="wrap">
                  {cells.map((iso, index) => {
                    if (iso === null) {
                      return (
                        <View
                          key={`blank-${index}`}
                          width={`${100 / 7}%`}
                          height={36}
                        />
                      );
                    }
                    const disabled =
                      (minimumDate !== undefined && iso < minimumDate) ||
                      (maximumDate !== undefined && iso > maximumDate);
                    const selected = iso === selectedDate;
                    const isToday = iso === todayIso();
                    return (
                      <View
                        key={iso}
                        width={`${100 / 7}%`}
                        height={36}
                        alignItems="center"
                        justifyContent="center"
                      >
                        <Pressable
                          disabled={disabled}
                          onPress={() => onSelectDate(iso)}
                          testID={`${testID}-day-${iso}`}
                          accessibilityRole="button"
                          accessibilityLabel={formatDisplayDate(iso)}
                          accessibilityState={{ disabled, selected }}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 15,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: selected
                              ? color.$primary
                              : "transparent",
                            borderWidth: isToday && !selected ? 1 : 0,
                            borderColor: color.$primaryLine,
                            opacity: disabled ? 0.3 : 1,
                          }}
                        >
                          <Text
                            fontSize={13}
                            fontWeight={selected ? "700" : "500"}
                            color={selected ? "$primaryInk" : "$text"}
                          >
                            {Number(iso.slice(8, 10))}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            {allowClear ? (
              <Pressable
                onPress={() => {
                  onClear?.();
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel={t("date.clearSelected")}
                testID={`${testID}-clear`}
                style={{
                  minHeight: 44,
                  justifyContent: "center",
                  alignItems: "center",
                  marginTop: 8,
                }}
              >
                <Text color="$primaryText" fontWeight="600">
                  {t("date.clear")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

type NativeDateSheetProps = {
  visible: boolean;
  value: string;
  minimumDate?: string;
  maximumDate?: string;
  allowClear: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
  label: string;
  locale?: string;
  testID: string;
};

/** Keep enough physical height for iOS's 216pt spinner plus sheet chrome. */
export function nativeDateSheetHeightPercent(windowHeight: number): number {
  return Math.min(88, Math.max(52, Math.ceil((460 / windowHeight) * 100)));
}

/** Percentage widths fall back to UIDatePicker's 320pt intrinsic width. */
export function nativeDatePickerWidth(windowWidth: number): number {
  return Math.max(0, windowWidth - 40);
}

function NativeDateSheet({
  visible,
  value,
  minimumDate,
  maximumDate,
  allowClear,
  onChange,
  onClose,
  label,
  locale,
  testID,
}: NativeDateSheetProps) {
  useT();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const fallback =
    maximumDate && validIsoDay(maximumDate) ? maximumDate : todayIso();
  const selected = nativeDate(value, fallback);
  const minimum =
    minimumDate && validIsoDay(minimumDate)
      ? nativeDate(minimumDate, fallback)
      : undefined;
  const maximum =
    maximumDate && validIsoDay(maximumDate)
      ? nativeDate(maximumDate, fallback)
      : undefined;
  const [draft, setDraft] = useState(selected);
  const selectedTime = selected.getTime();

  useEffect(() => {
    if (!visible) return;
    setDraft(new Date(selectedTime));
  }, [selectedTime, visible]);

  const footer = (
    <View flexDirection="row" gap={10}>
      {allowClear && value ? (
        <View flex={1}>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={() => {
              onChange("");
              onClose();
            }}
            testID={`${testID}-clear`}
          >
            {t("date.clear")}
          </Btn>
        </View>
      ) : null}
      <View flex={1}>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={() => {
            onChange(nativeDateToIso(draft));
            onClose();
          }}
          testID={`${testID}-confirm`}
        >
          {t("done")}
        </Btn>
      </View>
    </View>
  );
  const { color, mode } = usePalette();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View flex={1}>
        <BottomSheet
          visible={visible}
          onClose={onClose}
          eyebrow={t("date.selectEyebrow")}
          title={label}
          accent="primary"
          height={nativeDateSheetHeightPercent(windowHeight)}
          footer={footer}
          scrollable={false}
          testID={testID}
        >
          <View flex={1} justifyContent="center" testID={`${testID}-wheels`}>
            <DateTimePicker
              value={draft}
              mode="date"
              display="spinner"
              minimumDate={minimum}
              maximumDate={maximum}
              locale={dateLocale(locale)}
              themeVariant={mode}
              accentColor={color.$primaryLine}
              style={{
                width: nativeDatePickerWidth(windowWidth),
                alignSelf: "center",
              }}
              onChange={(event, nextDate) => {
                if (event.type === "set" && nextDate) setDraft(nextDate);
              }}
              testID={`${testID}-native`}
            />
          </View>
        </BottomSheet>
      </View>
    </Modal>
  );
}

export type DatePickerFieldProps = {
  /** Compact calendar trigger for date rows that already display their selection. */
  variant?: "field" | "icon";
  label: string;
  value: string;
  onChange: (value: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  allowClear?: boolean;
  disabled?: boolean;
  helperText?: string;
  locale?: string;
  testID?: string;
};

export function DatePickerField({
  variant = "field",
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  allowClear = true,
  disabled = false,
  helperText,
  locale,
  testID = "date-picker-field",
}: DatePickerFieldProps) {
  useT();
  const { color } = usePalette();
  const [open, setOpen] = useState(false);
  const display = formatDisplayDate(value, locale);
  const fallback =
    maximumDate && validIsoDay(maximumDate) ? maximumDate : todayIso();
  const selected = nativeDate(value, fallback);
  const minimum =
    minimumDate && validIsoDay(minimumDate)
      ? nativeDate(minimumDate, fallback)
      : undefined;
  const maximum =
    maximumDate && validIsoDay(maximumDate)
      ? nativeDate(maximumDate, fallback)
      : undefined;

  const handleNativeChange = (event: DateTimePickerEvent, nextDate?: Date) => {
    if (event.type === "set" && nextDate) onChange(nativeDateToIso(nextDate));
  };

  const openPicker = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: selected,
        mode: "date",
        display: "default",
        // ⚠ Never send a maximum without a minimum on Android.
        // @react-native-community/datetimepicker 8.6.0 (Android 8+) clamps
        // every pick to its minimum, and with no minimum given it clamps to 0 —
        // 1 January 1970. A date of birth in 1968 silently became 1970-01-01.
        // An explicit early minimum keeps the whole range selectable.
        minimumDate: minimum ?? (maximum ? ANDROID_EARLIEST_DATE : undefined),
        maximumDate: maximum,
        onChange: handleNativeChange,
      });
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <Pressable
        onPress={openPicker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={
          value
            ? t("date.selected", { label, date: display })
            : t("date.notSelected", { label })
        }
        accessibilityHint={t("date.opens")}
        accessibilityState={{ disabled }}
        testID={testID}
        style={({ pressed }) => ({
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        })}
      >
        {variant === "icon" ? (
          <View
            width={44}
            height={44}
            borderRadius={11}
            backgroundColor="$surface3"
            alignItems="center"
            justifyContent="center"
          >
            <IconCalendar size={19} color={color.$primaryText} />
          </View>
        ) : (
          <View
            minHeight={48}
            paddingHorizontal={14}
            borderRadius={12}
            borderWidth={1}
            borderColor="$border"
            backgroundColor="$surface2"
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <Text
              fontFamily="$body"
              fontSize={15}
              color={value ? "$text" : "$text3"}
            >
              {display}
            </Text>
            <IconChevronD size={18} color={color.$text3} />
          </View>
        )}
      </Pressable>
      {helperText ? (
        <Text fontFamily="$body" fontSize={11} color="$text3" marginTop={4}>
          {helperText}
        </Text>
      ) : null}
      {Platform.OS === "android" && allowClear && value ? (
        <Pressable
          onPress={() => onChange("")}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={t("date.clearField", {
            field: label.toLowerCase(),
          })}
          testID={`${testID}-clear`}
        >
          <Text color="$primaryText" fontSize={12} marginTop={6}>
            {t("date.clear")}
          </Text>
        </Pressable>
      ) : null}
      {Platform.OS === "ios" ? (
        <NativeDateSheet
          visible={open}
          value={value}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          allowClear={allowClear}
          onChange={onChange}
          onClose={() => setOpen(false)}
          label={label}
          locale={locale}
          testID={`${testID}-drawer`}
        />
      ) : null}
      {Platform.OS === "web" ? (
        <DateCalendarModal
          visible={open}
          selectedDate={value}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          allowClear={allowClear && value.length > 0}
          onClear={() => onChange("")}
          onSelectDate={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
          label={label}
          testID={`${testID}-calendar`}
        />
      ) : null}
    </>
  );
}
