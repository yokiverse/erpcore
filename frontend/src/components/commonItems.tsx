import React, { useState, useRef, useEffect, useId, useMemo, useCallback, forwardRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  X,
  Search,
  Check,
  AlertCircle,
  Plus,
  ArrowLeft,
  Info,
} from 'lucide-react';
import './common_items.css';

// ============================================================================
// SHARED TYPES & HELPERS
// ============================================================================
export type ComponentSize = 'sm' | 'md' | 'lg' | (string & {});
export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

function resolveSizeClass(prefix: string, size?: ComponentSize) {
  if (size === 'sm' || size === 'md' || size === 'lg') {
    return `${prefix}-${size}`;
  }
  return `${prefix}-md`;
}

// ============================================================================
// 1. LABEL (Solo Label)
// ============================================================================
export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  text?: React.ReactNode;
  label?: React.ReactNode;
  elseLabel?: React.ReactNode;
  fallbackLabel?: React.ReactNode;
  size?: ComponentSize;
  required?: boolean;
  muted?: boolean;
  htmlFor?: string;
  tooltip?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const Label: React.FC<LabelProps> = ({
  text,
  label,
  children,
  elseLabel,
  fallbackLabel,
  size = 'md',
  required = false,
  muted = false,
  htmlFor,
  tooltip,
  className = '',
  style = {},
  ...restProps
}) => {
  const resolvedLabel =
    text ??
    label ??
    (children !== undefined ? children : null) ??
    elseLabel ??
    fallbackLabel ??
    'Label';
  const sizeClass = resolveSizeClass('erp-label', size);

  return (
    <label
      htmlFor={htmlFor}
      className={`erp-label ${sizeClass} ${muted ? 'erp-label-muted' : ''} ${className}`.trim()}
      style={style}
      {...restProps}
    >
      <span>{resolvedLabel}</span>
      {required && (
        <span className="erp-label-required" title="Required field">
          *
        </span>
      )}
      {tooltip && (
        <span className="erp-label-tooltip" title={tooltip} aria-label={tooltip}>
          <Info size={13} />
        </span>
      )}
    </label>
  );
};

// ============================================================================
// 2. TEXT_BOX (Standalone Input)
// ============================================================================
export interface TextBoxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  value?: string | number | readonly string[];
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  placeholder?: string;
  elsePlaceholder?: string;
  fallbackPlaceholder?: string;
  size?: ComponentSize;
  width?: string | number;
  align?: 'left' | 'right' | 'center';
  error?: boolean;
  clearable?: boolean;
  onClear?: () => void;
  prefixIcon?: React.ReactNode;
  suffixIcon?: React.ReactNode;
  wrapperClassName?: string;
  wrapperStyle?: React.CSSProperties;
}

export const TextBox = forwardRef<HTMLInputElement, TextBoxProps>(
  (
    {
      value,
      onChange,
      placeholder,
      elsePlaceholder,
      fallbackPlaceholder,
      size = 'md',
      width,
      align = 'left',
      type = 'text',
      disabled = false,
      readOnly = false,
      error = false,
      clearable = false,
      onClear,
      prefixIcon,
      suffixIcon,
      className = '',
      style = {},
      wrapperStyle = {},
      wrapperClassName = '',
      ...inputProps
    },
    ref
  ) => {
    const resolvedPlaceholder =
      placeholder || elsePlaceholder || fallbackPlaceholder || 'Enter text...';

    const sizeClass = resolveSizeClass('erp-textbox', size);
    const hasPrefix = Boolean(prefixIcon);
    const showClear =
      clearable &&
      value !== undefined &&
      value !== null &&
      String(value).length > 0 &&
      !disabled &&
      !readOnly;
    const hasSuffix = Boolean(suffixIcon) || showClear;

    let paddingModifier = '';
    if (hasPrefix && hasSuffix) {
      paddingModifier = 'erp-textbox-has-both';
    } else if (hasPrefix) {
      paddingModifier = 'erp-textbox-has-prefix';
    } else if (hasSuffix) {
      paddingModifier = 'erp-textbox-has-suffix';
    }

    const handleClear = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (onClear) {
        onClear();
      } else if (onChange) {
        onChange({
          target: { value: '', name: inputProps.name || '' },
        } as React.ChangeEvent<HTMLInputElement>);
      }
    };

    const containerStyle: React.CSSProperties = {
      ...(width ? { width: typeof width === 'number' ? `${width}px` : width } : {}),
      ...wrapperStyle,
    };

    const inputStyle: React.CSSProperties = {
      ...(align !== 'left' ? { textAlign: align } : {}),
      ...style,
    };

    return (
      <div
        className={`erp-textbox-wrapper ${wrapperClassName}`.trim()}
        style={containerStyle}
      >
        {prefixIcon && (
          <span className="erp-textbox-prefix-icon" aria-hidden="true">
            {prefixIcon}
          </span>
        )}

        <input
          ref={ref}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={resolvedPlaceholder}
          disabled={disabled}
          readOnly={readOnly}
          className={`erp-textbox ${sizeClass} ${paddingModifier} ${error ? 'erp-textbox-error' : ''} ${className}`.trim()}
          style={inputStyle}
          {...inputProps}
        />

        {showClear ? (
          <span className="erp-textbox-suffix-icon">
            <button
              type="button"
              className="erp-textbox-clear-btn"
              onClick={handleClear}
              title="Clear text"
              tabIndex={-1}
            >
              <X size={14} />
            </button>
          </span>
        ) : suffixIcon ? (
          <span className="erp-textbox-suffix-icon" aria-hidden="true">
            {suffixIcon}
          </span>
        ) : null}
      </div>
    );
  }
);

TextBox.displayName = 'TextBox';

// ============================================================================
// 3. TEXT_AREA (Multiline Input)
// ============================================================================
export interface TextAreaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  placeholder?: string;
  elsePlaceholder?: string;
  fallbackPlaceholder?: string;
  size?: ComponentSize;
  error?: boolean;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(
  (
    {
      placeholder,
      elsePlaceholder,
      fallbackPlaceholder,
      size = 'md',
      rows = 3,
      error = false,
      className = '',
      ...textareaProps
    },
    ref
  ) => {
    const resolvedPlaceholder =
      placeholder || elsePlaceholder || fallbackPlaceholder || 'Enter details...';
    const sizeClass = resolveSizeClass('erp-textarea', size);

    return (
      <textarea
        ref={ref}
        rows={rows}
        placeholder={resolvedPlaceholder}
        className={`erp-textarea ${sizeClass} ${error ? 'erp-textbox-error' : ''} ${className}`.trim()}
        {...textareaProps}
      />
    );
  }
);

TextArea.displayName = 'TextArea';

// ============================================================================
// 4. LABEL_TEXT_BOX (Label + Input Cell)
// ============================================================================
export interface LabelTextBoxProps extends Omit<TextBoxProps, 'error'> {
  label?: React.ReactNode;
  elseLabel?: React.ReactNode;
  fallbackLabel?: React.ReactNode;
  layout?: 'vertical' | 'horizontal';
  required?: boolean;
  tooltip?: string;
  error?: string | boolean;
  helperText?: string;
  containerClassName?: string;
  containerStyle?: React.CSSProperties;
}

export const LabelTextBox = forwardRef<HTMLInputElement, LabelTextBoxProps>(
  (
    {
      label,
      elseLabel,
      fallbackLabel,
      placeholder,
      elsePlaceholder,
      fallbackPlaceholder,
      size = 'md',
      width,
      layout = 'vertical',
      required = false,
      tooltip,
      error,
      helperText,
      id: customId,
      containerClassName = '',
      containerStyle = {},
      ...textBoxProps
    },
    ref
  ) => {
    const autoId = useId();
    const inputId = customId || autoId;
    const isHorizontal = layout === 'horizontal';
    const hasError = Boolean(error);
    const errorMessage = typeof error === 'string' ? error : null;

    return (
      <div
        className={`erp-label-textbox-container ${isHorizontal ? 'erp-label-textbox-horizontal' : 'erp-label-textbox-vertical'} ${containerClassName}`.trim()}
        style={{
          ...(width ? { width: typeof width === 'number' ? `${width}px` : width } : {}),
          ...containerStyle,
        }}
      >
        <Label
          htmlFor={inputId}
          text={label}
          elseLabel={elseLabel}
          fallbackLabel={fallbackLabel}
          size={size}
          required={required}
          tooltip={tooltip}
        />

        <div className="erp-field-control">
          <TextBox
            ref={ref}
            id={inputId}
            size={size}
            placeholder={placeholder}
            elsePlaceholder={elsePlaceholder}
            fallbackPlaceholder={fallbackPlaceholder}
            error={hasError}
            {...textBoxProps}
          />

          {(errorMessage || helperText) && (
            <div className="erp-field-feedback">
              {errorMessage ? (
                <span className="erp-field-error">
                  <AlertCircle size={13} />
                  {errorMessage}
                </span>
              ) : (
                <span className="erp-field-helper">{helperText}</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

LabelTextBox.displayName = 'LabelTextBox';

// ============================================================================
// 5. LABEL_TEXT_AREA (Label + Multiline Input Cell)
// ============================================================================
export interface LabelTextAreaProps extends Omit<TextAreaProps, 'error'> {
  label?: React.ReactNode;
  elseLabel?: React.ReactNode;
  fallbackLabel?: React.ReactNode;
  required?: boolean;
  tooltip?: string;
  error?: string | boolean;
  helperText?: string;
  containerClassName?: string;
  containerStyle?: React.CSSProperties;
}

export const LabelTextArea = forwardRef<HTMLTextAreaElement, LabelTextAreaProps>(
  (
    {
      label,
      elseLabel,
      fallbackLabel,
      required = false,
      tooltip,
      size = 'md',
      error,
      helperText,
      id: customId,
      containerClassName = '',
      containerStyle = {},
      ...textareaProps
    },
    ref
  ) => {
    const autoId = useId();
    const inputId = customId || autoId;
    const hasError = Boolean(error);
    const errorMessage = typeof error === 'string' ? error : null;

    return (
      <div
        className={`erp-label-textbox-container erp-label-textbox-vertical ${containerClassName}`.trim()}
        style={containerStyle}
      >
        <Label
          htmlFor={inputId}
          text={label}
          elseLabel={elseLabel}
          fallbackLabel={fallbackLabel}
          size={size}
          required={required}
          tooltip={tooltip}
        />

        <div className="erp-field-control">
          <TextArea ref={ref} id={inputId} size={size} error={hasError} {...textareaProps} />

          {(errorMessage || helperText) && (
            <div className="erp-field-feedback">
              {errorMessage ? (
                <span className="erp-field-error">
                  <AlertCircle size={13} />
                  {errorMessage}
                </span>
              ) : (
                <span className="erp-field-helper">{helperText}</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

LabelTextArea.displayName = 'LabelTextArea';

// ============================================================================
// 6. SEARCHABLE DROPDOWN (Dropdown UI)
// ============================================================================
export interface DropdownOption {
  label: string;
  value: any;
  subtitle?: string | null;
  [key: string]: any;
}

export interface SearchableDropdownProps {
  id?: string;
  options?: (string | number | DropdownOption | Record<string, any>)[];
  value?: any;
  onChange?: (value: any, option: any) => void;
  placeholder?: string;
  elsePlaceholder?: string;
  fallbackPlaceholder?: string;
  searchPlaceholder?: string;
  elseSearchPlaceholder?: string;
  fallbackSearchPlaceholder?: string;
  size?: ComponentSize;
  width?: string | number;
  clearable?: boolean;
  disabled?: boolean;
  loading?: boolean;
  error?: boolean;
  emptyMessage?: string;
  onCreateNew?: (query: string) => void;
  createNewLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const SearchableDropdown: React.FC<SearchableDropdownProps> = ({
  id,
  options = [],
  value,
  onChange,
  placeholder,
  elsePlaceholder,
  fallbackPlaceholder,
  searchPlaceholder,
  elseSearchPlaceholder,
  fallbackSearchPlaceholder,
  size = 'md',
  width = '100%',
  clearable = true,
  disabled = false,
  loading = false,
  error = false,
  emptyMessage = 'No options found',
  onCreateNew,
  createNewLabel = 'Add New',
  className = '',
  style = {},
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 220);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const estimatedHeight = 290;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + menuWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuWidth - 8);
    }

    const maxListHeight = openUpward
      ? Math.max(120, Math.min(230, spaceAbove - 56))
      : Math.max(120, Math.min(230, spaceBelow - 56));

    setMenuStyle({
      position: 'fixed',
      left: `${left}px`,
      width: `${menuWidth}px`,
      right: 'auto',
      ...(openUpward
        ? { bottom: `${window.innerHeight - rect.top + 4}px`, top: 'auto' }
        : { top: `${rect.bottom + 4}px`, bottom: 'auto' }),
      ['--erp-dropdown-max-h' as any]: `${maxListHeight}px`,
    });
  }, []);

  const normalizedOptions = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'string' || typeof opt === 'number') {
        return { label: String(opt), value: opt, subtitle: null as string | null, raw: opt };
      }
      if (opt && typeof opt === 'object') {
        const optLabel =
          opt.label ?? opt.name ?? opt.text ?? opt.title ?? String(opt.value ?? opt.id ?? '');
        const optValue = opt.value ?? opt.id ?? opt.code ?? optLabel;
        const optSubtitle = opt.subtitle ?? opt.description ?? opt.category ?? null;
        return { label: String(optLabel), value: optValue, subtitle: optSubtitle, raw: opt };
      }
      return { label: '', value: '', subtitle: null as string | null, raw: opt };
    });
  }, [options]);

  const selectedOption = normalizedOptions.find((opt) => opt.value === value) || null;

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return normalizedOptions;
    const lowerQuery = searchQuery.toLowerCase();
    return normalizedOptions.filter((opt) => {
      const matchLabel = opt.label.toLowerCase().includes(lowerQuery);
      const matchValue = String(opt.value).toLowerCase().includes(lowerQuery);
      const matchSubtitle = opt.subtitle
        ? String(opt.subtitle).toLowerCase().includes(lowerQuery)
        : false;
      return matchLabel || matchValue || matchSubtitle;
    });
  }, [normalizedOptions, searchQuery]);

  const resolvedTriggerPlaceholder =
    placeholder || elsePlaceholder || fallbackPlaceholder || 'Select an option...';
  const resolvedSearchPlaceholder =
    searchPlaceholder || elseSearchPlaceholder || fallbackSearchPlaceholder || 'Search options...';

  const triggerSizeClass = resolveSizeClass('erp-dropdown-trigger', size);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !(menuRef.current && menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const handleReposition = () => updateMenuPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, updateMenuPosition]);

  const scrollToIndex = (index: number) => {
    if (!listRef.current) return;
    const items = listRef.current.children;
    if (items[index]) {
      (items[index] as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  };

  const handleOpenToggle = () => {
    if (disabled) return;
    if (!isOpen) setFocusedIndex(-1);
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (option: (typeof normalizedOptions)[number]) => {
    if (disabled) return;
    onChange?.(option.value, option.raw);
    setIsOpen(false);
    setSearchQuery('');
  };

  const handleClear = (
    e: React.MouseEvent<HTMLSpanElement> | React.KeyboardEvent<HTMLSpanElement>
  ) => {
    e.stopPropagation();
    if (disabled) return;
    onChange?.(null, null);
    setSearchQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev < filteredOptions.length - 1 ? prev + 1 : 0;
          scrollToIndex(next);
          return next;
        });
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev > 0 ? prev - 1 : filteredOptions.length - 1;
          scrollToIndex(next);
          return next;
        });
        break;
      case 'Enter':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < filteredOptions.length) {
          handleSelect(filteredOptions[focusedIndex]);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        break;
      case 'Tab':
        setIsOpen(false);
        break;
      default:
        break;
    }
  };

  const renderHighlightedText = (text: string, query: string) => {
    if (!query) return text;
    const index = text.toLowerCase().indexOf(query.toLowerCase());
    if (index === -1) return text;
    const before = text.substring(0, index);
    const match = text.substring(index, index + query.length);
    const after = text.substring(index + query.length);
    return (
      <>
        {before}
        <mark className="erp-dropdown-item-highlight">{match}</mark>
        {after}
      </>
    );
  };

  const containerStyle: React.CSSProperties = {
    ...(width ? { width: typeof width === 'number' ? `${width}px` : width } : {}),
    ...style,
  };

  return (
    <div
      ref={containerRef}
      className={`erp-dropdown-wrapper ${onCreateNew ? 'erp-dropdown-with-add' : ''} ${className}`.trim()}
      style={containerStyle}
      onKeyDown={handleKeyDown}
    >
      <div className="erp-dropdown-control-row">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          onClick={handleOpenToggle}
          className={`erp-dropdown-trigger ${triggerSizeClass} ${isOpen ? 'erp-dropdown-open' : ''} ${error ? 'erp-textbox-error' : ''}`.trim()}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
        >
          <div className="erp-dropdown-value-container">
            {selectedOption ? (
              <span>{selectedOption.label}</span>
            ) : (
              <span className="erp-dropdown-placeholder">{resolvedTriggerPlaceholder}</span>
            )}
          </div>

          <div className="erp-dropdown-actions">
            {clearable && selectedOption && !disabled && (
              <span
                role="button"
                tabIndex={0}
                className="erp-textbox-clear-btn"
                onClick={handleClear}
                onKeyDown={(e) => e.key === 'Enter' && handleClear(e)}
                title="Clear selection"
              >
                <X size={14} />
              </span>
            )}
            <ChevronDown
              size={16}
              className={`erp-dropdown-chevron ${isOpen ? 'erp-dropdown-chevron-rotated' : ''}`}
            />
          </div>
        </button>

        {onCreateNew && (
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
              onCreateNew(searchQuery.trim());
            }}
            className={`erp-dropdown-add-btn ${resolveSizeClass('erp-dropdown-add-btn', size)}`}
            title={createNewLabel}
            aria-label={createNewLabel}
          >
            <Plus size={14} strokeWidth={2.2} />
          </button>
        )}
      </div>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            className="erp-dropdown-menu erp-dropdown-menu-portal"
            role="listbox"
            style={menuStyle}
            onKeyDown={handleKeyDown}
          >
            <div className="erp-dropdown-search-box">
              <Search size={14} className="erp-dropdown-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setFocusedIndex(0);
                }}
                placeholder={resolvedSearchPlaceholder}
                className="erp-dropdown-search-input"
                onClick={(e) => e.stopPropagation()}
              />
            </div>

            <ul
              ref={listRef}
              className="erp-dropdown-list"
              style={{ maxHeight: 'var(--erp-dropdown-max-h, 230px)' }}
            >
              {loading ? (
                <li className="erp-dropdown-loading">Loading options...</li>
              ) : filteredOptions.length === 0 ? (
                <li className="erp-dropdown-empty">{emptyMessage}</li>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = Boolean(selectedOption && selectedOption.value === opt.value);
                  const isFocused = idx === focusedIndex;
                  return (
                    <li
                      key={`${opt.value}-${idx}`}
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(opt)}
                      onMouseEnter={() => setFocusedIndex(idx)}
                      className={`erp-dropdown-item ${isSelected ? 'erp-dropdown-item-selected' : ''} ${isFocused ? 'erp-dropdown-item-focused' : ''}`}
                    >
                      <div className="erp-dropdown-item-content">
                        <span className="erp-dropdown-item-title">
                          {renderHighlightedText(opt.label, searchQuery)}
                        </span>
                        {opt.subtitle && (
                          <span className="erp-dropdown-item-subtitle">{opt.subtitle}</span>
                        )}
                      </div>
                      {isSelected && <Check size={15} color="var(--erp-border-focus)" />}
                    </li>
                  );
                })
              )}
            </ul>

            {onCreateNew && (
              <div className="erp-dropdown-footer-action">
                <button
                  type="button"
                  className="erp-dropdown-create-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const query = searchQuery.trim();
                    setIsOpen(false);
                    setSearchQuery('');
                    onCreateNew(query);
                  }}
                >
                  <Plus size={14} strokeWidth={2.2} />
                  <span>
                    {searchQuery.trim()
                      ? `${createNewLabel}: "${searchQuery.trim()}"`
                      : createNewLabel}
                  </span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

// ============================================================================
// 7. LABEL_DROPDOWN (Label + Dropdown Cell)
// ============================================================================
export interface LabelDropdownProps extends Omit<SearchableDropdownProps, 'error'> {
  label?: React.ReactNode;
  elseLabel?: React.ReactNode;
  fallbackLabel?: React.ReactNode;
  layout?: 'vertical' | 'horizontal';
  required?: boolean;
  tooltip?: string;
  error?: string | boolean;
  helperText?: string;
  containerClassName?: string;
  containerStyle?: React.CSSProperties;
}

export const LabelDropdown: React.FC<LabelDropdownProps> = ({
  label,
  elseLabel,
  fallbackLabel,
  layout = 'vertical',
  required = false,
  tooltip,
  size = 'md',
  error,
  helperText,
  id: customId,
  containerClassName = '',
  containerStyle = {},
  ...dropdownProps
}) => {
  const autoId = useId();
  const fieldId = customId || autoId;
  const isHorizontal = layout === 'horizontal';
  const hasError = Boolean(error);
  const errorMessage = typeof error === 'string' ? error : null;

  return (
    <div
      className={`erp-label-textbox-container ${isHorizontal ? 'erp-label-textbox-horizontal' : 'erp-label-textbox-vertical'} ${containerClassName}`.trim()}
      style={containerStyle}
    >
      <Label
        htmlFor={fieldId}
        text={label}
        elseLabel={elseLabel}
        fallbackLabel={fallbackLabel}
        size={size}
        required={required}
        tooltip={tooltip}
      />

      <div className="erp-field-control">
        <SearchableDropdown id={fieldId} size={size} error={hasError} {...dropdownProps} />

        {(errorMessage || helperText) && (
          <div className="erp-field-feedback">
            {errorMessage ? (
              <span className="erp-field-error">
                <AlertCircle size={13} />
                {errorMessage}
              </span>
            ) : (
              <span className="erp-field-helper">{helperText}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 8. CHECK_BOX (Labeled Checkbox Cell)
// ============================================================================
export interface CheckBoxProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  size?: ComponentSize;
  id?: string;
  className?: string;
}

export const CheckBox: React.FC<CheckBoxProps> = ({
  checked = false,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
  id: customId,
  className = '',
}) => {
  const autoId = useId();
  const inputId = customId || autoId;

  return (
    <label
      htmlFor={inputId}
      className={`erp-checkbox-cell ${resolveSizeClass('erp-checkbox', size)} ${disabled ? 'erp-checkbox-disabled' : ''} ${className}`.trim()}
    >
      <input
        id={inputId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
        className="erp-checkbox-input"
      />
      <span className="erp-checkbox-text">
        {label && <span className="erp-checkbox-label">{label}</span>}
        {description && <span className="erp-checkbox-desc">{description}</span>}
      </span>
    </label>
  );
};

// ============================================================================
// 9. READ_ONLY_CELL (Solo Display / Computed Value Cell)
// ============================================================================
export interface ReadOnlyCellProps {
  label?: React.ReactNode;
  value?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  emphasis?: 'normal' | 'strong' | 'accent';
  size?: ComponentSize;
  bare?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ReadOnlyCell: React.FC<ReadOnlyCellProps> = ({
  label,
  value,
  align = 'left',
  emphasis = 'normal',
  size = 'md',
  bare = false,
  className = '',
  style,
}) => {
  const valueNode = (
    <div
      className={`erp-readonly-value ${bare ? 'erp-readonly-bare' : ''} ${resolveSizeClass('erp-readonly', size)} erp-readonly-${emphasis} ${className}`.trim()}
      style={{ textAlign: align, ...style }}
    >
      {value ?? '—'}
    </div>
  );

  if (!label) return valueNode;

  return (
    <div className="erp-label-textbox-container erp-label-textbox-vertical">
      <Label text={label} size={size} muted />
      <div className="erp-field-control">{valueNode}</div>
    </div>
  );
};

// ============================================================================
// 10. TRANSACTION FORM BUTTON (Global "Create New" Trigger)
// ============================================================================
export type TransactionButtonSize = 'sm' | 'md' | 'lg';
export type TransactionButtonVariant = 'primary' | 'secondary' | 'outline';

export interface TransactionFormButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label?: React.ReactNode;
  text?: React.ReactNode;
  elseLabel?: React.ReactNode;
  size?: TransactionButtonSize;
  variant?: TransactionButtonVariant;
  icon?: React.ReactNode | null;
  loading?: boolean;
  fullWidth?: boolean;
}

export const TransactionFormButton = forwardRef<
  HTMLButtonElement,
  TransactionFormButtonProps
>(
  (
    {
      label,
      text,
      children,
      elseLabel = 'Create New',
      size = 'md',
      variant = 'primary',
      icon,
      loading = false,
      fullWidth = false,
      type = 'button',
      disabled = false,
      className = '',
      style,
      ...restProps
    },
    ref
  ) => {
    const resolvedLabel = label ?? text ?? children ?? elseLabel;
    const sizeClass = resolveSizeClass('erp-tx-form-btn', size);
    const variantClass = `erp-tx-form-btn-${variant}`;
    const iconSize = size === 'sm' ? 14 : size === 'lg' ? 18 : 16;
    const resolvedIcon =
      icon === undefined ? <Plus size={iconSize} aria-hidden="true" /> : icon;

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={`erp-tx-form-btn ${sizeClass} ${variantClass} ${fullWidth ? 'erp-tx-form-btn-full' : ''} ${className}`.trim()}
        style={style}
        {...restProps}
      >
        {resolvedIcon && <span className="erp-tx-form-btn-icon">{resolvedIcon}</span>}
        <span>{loading ? 'Loading...' : resolvedLabel}</span>
      </button>
    );
  }
);

TransactionFormButton.displayName = 'TransactionFormButton';

// ============================================================================
// 11. ACTION BUTTON (Standard Form Actions)
// ============================================================================
export interface ActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label?: React.ReactNode;
  size?: TransactionButtonSize;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  loading?: boolean;
}

export const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(
  (
    {
      label,
      children,
      size = 'md',
      variant = 'outline',
      icon,
      iconOnly = false,
      loading = false,
      type = 'button',
      disabled = false,
      className = '',
      ...restProps
    },
    ref
  ) => {
    const resolvedLabel = label ?? children;
    const sizeClass = resolveSizeClass('erp-tx-form-btn', size);

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={`erp-tx-form-btn ${sizeClass} erp-btn-${variant} ${iconOnly ? 'erp-btn-icon-only' : ''} ${className}`.trim()}
        {...restProps}
      >
        {icon && <span className="erp-tx-form-btn-icon">{icon}</span>}
        {!iconOnly && resolvedLabel && (
          <span>{loading ? 'Working...' : resolvedLabel}</span>
        )}
      </button>
    );
  }
);

ActionButton.displayName = 'ActionButton';

// ============================================================================
// 12. FORM HEADER & FORM SECTION
// ============================================================================
export interface FormHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  status?: string;
  statusTone?: 'draft' | 'submitted' | 'info' | 'warning';
  onBack?: () => void;
  backLabel?: string;
  actions?: React.ReactNode;
}

export const FormHeader: React.FC<FormHeaderProps> = ({
  title,
  subtitle,
  status,
  statusTone = 'draft',
  onBack,
  backLabel = 'Back',
  actions,
}) => {
  return (
    <div className="erp-form-header">
      <div className="erp-form-header-left">
        {onBack && (
          <ActionButton
            variant="ghost"
            size="sm"
            icon={<ArrowLeft size={15} />}
            label={backLabel}
            onClick={onBack}
          />
        )}
        <div className="erp-form-title-block">
          <div className="erp-form-title-row">
            <h2 className="erp-form-title">{title}</h2>
            {status && (
              <span className={`erp-status-badge erp-status-${statusTone}`}>
                {status}
              </span>
            )}
          </div>
          {subtitle && <p className="erp-form-subtitle">{subtitle}</p>}
        </div>
      </div>

      {actions && <div className="erp-form-header-actions">{actions}</div>}
    </div>
  );
};

export interface FormSectionProps {
  title?: React.ReactNode;
  description?: React.ReactNode;
  columns?: 1 | 2 | 3 | 4;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const FormSection: React.FC<FormSectionProps> = ({
  title,
  description,
  columns,
  headerRight,
  children,
  className = '',
}) => {
  return (
    <section className={`erp-form-section ${className}`.trim()}>
      {(title || description || headerRight) && (
        <div className="erp-form-section-header">
          <div>
            {title && <h3 className="erp-form-section-title">{title}</h3>}
            {description && <p className="erp-form-section-desc">{description}</p>}
          </div>
          {headerRight && <div>{headerRight}</div>}
        </div>
      )}
      <div
        className={columns ? `erp-form-grid erp-form-grid-${columns}` : 'erp-form-section-body'}
      >
        {children}
      </div>
    </section>
  );
};

// ============================================================================
// 13. EDITABLE GRID (Line Items & Allocations Table)
// ============================================================================
export interface EditableGridColumn {
  key: string;
  label: string;
  required?: boolean;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'right' | 'center';
  render: (row: any, rowIndex: number) => React.ReactNode;
}

export interface EditableGridProps {
  columns: EditableGridColumn[];
  rows: any[];
  onAddRow?: () => void;
  addRowLabel?: string;
  emptyMessage?: string;
  footerLeft?: React.ReactNode;
}

export const EditableGrid: React.FC<EditableGridProps> = ({
  columns,
  rows,
  onAddRow,
  addRowLabel = 'Add Row',
  emptyMessage = 'No rows added yet.',
  footerLeft,
}) => {
  return (
    <div className="erp-grid-container">
      <div className="erp-grid-scroll">
        <table className="erp-grid-table">
          <thead>
            <tr>
              <th className="erp-grid-th erp-grid-idx">#</th>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className="erp-grid-th"
                  style={{
                    width: col.width,
                    minWidth: col.minWidth || col.width,
                    textAlign: col.align || 'left',
                  }}
                >
                  <Label
                    text={col.label}
                    required={col.required}
                    size="sm"
                    className="erp-grid-th-label"
                    style={{
                      justifyContent:
                        col.align === 'right'
                          ? 'flex-end'
                          : col.align === 'center'
                            ? 'center'
                            : 'flex-start',
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="erp-grid-empty">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={row.id ?? idx} className="erp-grid-tr">
                  <td className="erp-grid-td erp-grid-idx">{idx + 1}</td>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className="erp-grid-td"
                      style={{ textAlign: col.align || 'left' }}
                    >
                      {col.render(row, idx)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(onAddRow || footerLeft) && (
        <div className="erp-grid-footer">
          <div>
            {onAddRow && (
              <ActionButton
                variant="secondary"
                size="sm"
                icon={<Plus size={14} />}
                label={addRowLabel}
                onClick={onAddRow}
              />
            )}
          </div>
          {footerLeft && <div>{footerLeft}</div>}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 14. TOTALS SUMMARY
// ============================================================================
export interface TotalRowItem {
  label: React.ReactNode;
  value: React.ReactNode;
  emphasis?: 'normal' | 'strong' | 'accent';
  divider?: boolean;
}

export interface TotalsSummaryProps {
  rows: TotalRowItem[];
  className?: string;
}

export const TotalsSummary: React.FC<TotalsSummaryProps> = ({ rows, className = '' }) => {
  return (
    <div className={`erp-totals-card ${className}`.trim()}>
      {rows.map((row, idx) => (
        <React.Fragment key={idx}>
          {row.divider && <div className="erp-totals-divider" />}
          <div
            className={`erp-totals-row ${row.emphasis === 'accent' ? 'erp-totals-accent' : row.emphasis === 'strong' ? 'erp-totals-strong' : ''}`}
          >
            <span className="erp-totals-label">{row.label}</span>
            <span className="erp-totals-value">{row.value}</span>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
};

// ============================================================================
// 15. MODAL (Minimal Reusable Dialog for View Forms & Overlays)
// ============================================================================
export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  status?: string;
  statusTone?: 'draft' | 'submitted' | 'info' | 'warning';
  width?: string | number;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  status,
  statusTone = 'draft',
  width = 880,
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="erp-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="erp-modal-dialog"
        role="dialog"
        aria-modal="true"
        style={{ maxWidth: typeof width === 'number' ? `${width}px` : width }}
      >
        <div className="erp-modal-header">
          <div className="erp-form-title-block">
            <div className="erp-form-title-row">
              {title && <h3 className="erp-form-title">{title}</h3>}
              {status && (
                <span className={`erp-status-badge erp-status-${statusTone}`}>
                  {status}
                </span>
              )}
            </div>
            {subtitle && <p className="erp-form-subtitle">{subtitle}</p>}
          </div>
          <ActionButton
            size="sm"
            variant="ghost"
            iconOnly
            aria-label="Close dialog"
            title="Close"
            icon={<X size={17} />}
            onClick={onClose}
          />
        </div>

        <div className="erp-modal-body">{children}</div>

        {footer && <div className="erp-modal-footer">{footer}</div>}
      </div>
    </div>
  );
};

// ============================================================================
// 16. REVISION HISTORY BAR (Shows /1, /2, /3 Chain in View Modals)
// ============================================================================
export interface RevisionChainItem {
  doc_no: string;
  revision_no: number;
  status: string;
  amended_from?: string | null;
  amended_to?: string | null;
  is_cancelled?: boolean;
}

export interface RevisionHistoryBarProps {
  chain?: RevisionChainItem[];
  currentDocNo?: string;
  amendedFrom?: string | null;
  amendedTo?: string | null;
  cancelReason?: string;
  onSelectDoc?: (docNo: string) => void;
}

export const RevisionHistoryBar: React.FC<RevisionHistoryBarProps> = ({
  chain = [],
  currentDocNo,
  amendedFrom,
  amendedTo,
  cancelReason,
  onSelectDoc,
}) => {
  const hasHistory = chain.length > 1 || Boolean(amendedFrom) || Boolean(amendedTo) || Boolean(cancelReason);
  if (!hasHistory) return null;

  return (
    <FormSection title="Revision History" columns={1}>
      {chain.length > 1 && (
        <div className="erp-revision-chain">
          {chain.map((rev) => {
            const isCurrent = rev.doc_no === currentDocNo;
            return (
              <button
                key={rev.doc_no}
                type="button"
                className={`erp-revision-chip ${isCurrent ? 'active' : ''}`}
                onClick={() => onSelectDoc?.(rev.doc_no)}
              >
                <span>{rev.doc_no}</span>
                <span style={{ opacity: 0.7 }}>({rev.status})</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="erp-form-grid erp-form-grid-3">
        {amendedFrom && <ReadOnlyCell label="Amended From" value={amendedFrom} size="sm" />}
        {amendedTo && <ReadOnlyCell label="Replaced By" value={amendedTo} size="sm" />}
        {cancelReason && <ReadOnlyCell label="Cancel / Revision Reason" value={cancelReason} size="sm" />}
      </div>
    </FormSection>
  );
};

// ============================================================================
// 17. ACTION MENU (Portaled "Make ▾" Follow-up Actions Button)
// ============================================================================
export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}

export interface ActionMenuProps {
  label?: string;
  items: ActionMenuItem[];
  disabled?: boolean;
  title?: string;
  size?: TransactionButtonSize;
  variant?: ButtonVariant;
}

export const ActionMenu: React.FC<ActionMenuProps> = ({
  label = 'Make',
  items = [],
  disabled = false,
  title,
  size = 'sm',
  variant = 'outline',
}) => {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = 200;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const openUpward = window.innerHeight - rect.bottom < 180 && rect.top > 180;
    setMenuStyle({
      position: 'fixed',
      left: `${left}px`,
      width: `${width}px`,
      ...(openUpward
        ? { bottom: `${window.innerHeight - rect.top + 4}px`, top: 'auto' }
        : { top: `${rect.bottom + 4}px`, bottom: 'auto' }),
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    reposition();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
    };
  }, [open, reposition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`erp-tx-form-btn ${resolveSizeClass('erp-tx-form-btn', size)} erp-btn-${variant}`.trim()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <span>{label}</span>
        <ChevronDown
          size={13}
          className={`erp-dropdown-chevron ${open ? 'erp-dropdown-chevron-rotated' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="erp-action-menu"
            style={menuStyle}
            onClick={(e) => e.stopPropagation()}
          >
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className="erp-action-menu-item"
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
              >
                {item.icon && <span className="erp-action-menu-icon">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
};

// ============================================================================
// COMPATIBILITY ALIASES (lowercase / snake_case)
// ============================================================================
/* oxlint-disable react/only-export-components */
export const label = Label;
export const text_box = TextBox;
export const label_text_box = LabelTextBox;
export const searchabledropdown = SearchableDropdown;

const CommonItems = {
  Label,
  TextBox,
  TextArea,
  LabelTextBox,
  LabelTextArea,
  SearchableDropdown,
  LabelDropdown,
  CheckBox,
  ReadOnlyCell,
  TransactionFormButton,
  ActionButton,
  FormHeader,
  FormSection,
  EditableGrid,
  TotalsSummary,
  Modal,
  RevisionHistoryBar,
  ActionMenu,
  label: Label,
  text_box: TextBox,
  label_text_box: LabelTextBox,
  searchabledropdown: SearchableDropdown,
};

export default CommonItems;
/* oxlint-enable react/only-export-components */
