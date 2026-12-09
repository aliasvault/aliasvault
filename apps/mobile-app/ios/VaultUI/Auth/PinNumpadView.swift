import SwiftUI

/// Reusable numpad view component for PIN entry
public struct PinNumpadView: View {
    let colorScheme: ColorScheme
    let canSubmit: Bool
    let onDigit: (String) -> Void
    let onBackspace: () -> Void
    let onSubmit: (() -> Void)?

    /// Passing `onSubmit` shows a submit key in the bottom-left slot, enabled while `canSubmit` is true.
    public init(
        colorScheme: ColorScheme,
        canSubmit: Bool = false,
        onDigit: @escaping (String) -> Void,
        onBackspace: @escaping () -> Void,
        onSubmit: (() -> Void)? = nil
    ) {
        self.colorScheme = colorScheme
        self.canSubmit = canSubmit
        self.onDigit = onDigit
        self.onBackspace = onBackspace
        self.onSubmit = onSubmit
    }

    public var body: some View {
        VStack(spacing: 10) {
            // Row 1: 1-3
            HStack(spacing: 10) {
                ForEach(1...3, id: \.self) { num in
                    NumpadButton(value: "\(num)", colorScheme: colorScheme) {
                        onDigit("\(num)")
                    }
                }
            }

            // Row 2: 4-6
            HStack(spacing: 10) {
                ForEach(4...6, id: \.self) { num in
                    NumpadButton(value: "\(num)", colorScheme: colorScheme) {
                        onDigit("\(num)")
                    }
                }
            }

            // Row 3: 7-9
            HStack(spacing: 10) {
                ForEach(7...9, id: \.self) { num in
                    NumpadButton(value: "\(num)", colorScheme: colorScheme) {
                        onDigit("\(num)")
                    }
                }
            }

            // Row 4: Submit (or empty), 0, Backspace
            HStack(spacing: 10) {
                if let onSubmit = onSubmit {
                    NumpadSubmitButton(isEnabled: canSubmit, colorScheme: colorScheme, action: onSubmit)
                } else {
                    Color.clear
                        .frame(height: 56)
                }

                // 0 button
                NumpadButton(value: "0", colorScheme: colorScheme) {
                    onDigit("0")
                }

                // Backspace button
                NumpadButton(icon: "delete.left", colorScheme: colorScheme) {
                    onBackspace()
                }
            }
        }
        .padding(.horizontal, 32)
        .padding(.bottom, 32)
    }
}

/// Numpad key that submits the PIN, filled with the primary color once enabled.
internal struct NumpadSubmitButton: View {
    let isEnabled: Bool
    let colorScheme: ColorScheme
    let action: () -> Void

    @State private var isPressed = false

    private var colors: ColorConstants.Colors.Type {
        ColorConstants.colors(for: colorScheme)
    }

    var body: some View {
        Button(action: action) {
            ZStack {
                RoundedRectangle(cornerRadius: 12)
                    .fill(isEnabled ? colors.primary : colors.accentBackground)

                if isPressed {
                    RoundedRectangle(cornerRadius: 12)
                        .fill(Color.white.opacity(0.25))
                }

                Image(systemName: "arrow.right")
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundColor(isEnabled ? colors.primarySurfaceText : colors.text.opacity(0.25))
            }
            .frame(height: 56)
            .animation(.easeInOut(duration: 0.2), value: isEnabled)
        }
        .buttonStyle(NumpadButtonStyle(isPressed: $isPressed))
        .disabled(!isEnabled)
        .accessibilityLabel(Text(String(localized: "next", bundle: Bundle.vaultUI)))
    }
}
