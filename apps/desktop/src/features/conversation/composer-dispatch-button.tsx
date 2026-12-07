import { StopSquareIcon } from "../../ui/icons";

interface ComposerDispatchButtonProps {
  readonly action: "send" | "queue" | "stop";
  readonly label: string;
  readonly disabled?: boolean;
  readonly testId?: string;
  readonly onClick: () => void;
}

export function ComposerDispatchButton({
  action,
  label,
  disabled,
  testId,
  onClick,
}: ComposerDispatchButtonProps) {
  return (
    <button
      aria-label={label}
      className={`button button--primary composer__dispatch${action === "stop" ? " composer__stop" : ""}`}
      data-dispatch={action}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      <span className="composer__dispatch-icon" key={action} aria-hidden="true">
        {action === "stop" ? (
          <StopSquareIcon />
        ) : (
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.55"
          >
            {action === "queue" ? (
              <path d="M4 5.5h11M4 10h7m-7 4.5h4m5.5 0h5m-2.5-2.5v5" />
            ) : (
              <path d="m5 13.5 9-8m-6.5 0H14V12" />
            )}
          </svg>
        )}
      </span>
    </button>
  );
}
