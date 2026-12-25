import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { themedStyles, usePalette } from "../theme/ColourMode";
import { t } from "@persistence/i18n";

type Props = {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

/**
 * Catches unhandled React render errors and displays a fallback UI.
 * This is the one valid use of a class component.
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("ErrorBoundary caught:", error, errorInfo);
    this.props.onError?.(error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <ErrorPage
          message={this.state.error!.message}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}

function ErrorPage({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t("somethingWentWrong")}</Text>
      <Text style={styles.message}>{message}</Text>
      <Pressable style={styles.button} onPress={onRetry}>
        <Text style={styles.buttonText}>{t("tryAgainTitle")}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(({ color, pick }) => ({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: pick("#0A0A0F", color.$bg),
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    color: pick("#FFFFFF", color.$text),
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    color: pick("#B3B3BD", color.$text2),
    textAlign: "center",
    marginBottom: 16,
  },
  button: {
    borderColor: pick("#00D4FF", color.$primaryLine),
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  buttonText: {
    color: pick("#00D4FF", color.$primaryText),
    fontSize: 14,
    fontWeight: "600",
  },
}));
