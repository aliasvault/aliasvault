import SwiftUI
import Macaw
import RustCoreFramework
import VaultModels

/// The logo of a Login or Alias item in the autofill picker, or its type icon when it has none.
public struct ItemLogoView: View {
    let logoData: Data?
    let itemType: String

    @Environment(\.colorScheme) private var colorScheme

    public init(logoData: Data?, itemType: String) {
        self.logoData = logoData
        self.itemType = itemType
    }

    private func detectMimeType(_ data: Data) -> String {
        // Check for SVG
        if let str = String(data: data.prefix(5), encoding: .utf8)?.lowercased(),
           str.contains("<?xml") || str.contains("<svg") {
            return "image/svg+xml"
        }

        // Check file signature for PNG
        let bytes = [UInt8](data.prefix(4))
        if bytes.count >= 4 &&
            bytes[0] == 0x89 && bytes[1] == 0x50 &&
            bytes[2] == 0x4E && bytes[3] == 0x47 {
            return "image/png"
        }

        return "image/x-icon"
    }

    private func renderSVGNode(_ data: Data) -> Node? {
        // Normalize SVG to improve drawing by native (non-browser) renderers.
        guard let normalized = RustCoreFramework.normalizeSvgLogo(svg: data, dark: colorScheme == .dark),
              let svgString = String(data: normalized, encoding: .utf8) else {
            return nil
        }
        return try? SVGParser.parse(text: svgString)
    }

    struct SVGImageView: UIViewRepresentable {
        let node: Node

        func makeUIView(context: Context) -> MacawView {
            let macawView = MacawView(node: node, frame: CGRect(x: 0, y: 0, width: 32, height: 32))
            macawView.backgroundColor = .clear
            macawView.contentMode = .scaleAspectFit
            macawView.node.place = Transform.identity
            return macawView
        }

        func updateUIView(_ uiView: MacawView, context: Context) {
            uiView.node = node
            uiView.backgroundColor = .clear
            uiView.contentMode = .scaleAspectFit
            uiView.node.place = Transform.identity
        }

        func sizeThatFits(_ proposal: ProposedViewSize, uiView: MacawView, context: Context) -> CGSize? {
            proposal.replacingUnspecifiedDimensions(by: CGSize(width: 32, height: 32))
        }
    }

    public var body: some View {
        Group {
            if let logoData = logoData, !logoData.isEmpty {
                renderLogo(logoData: logoData)
            } else {
                renderSVGIcon(svg: itemType == ItemType.alias ? ItemTypeIcons.alias : ItemTypeIcons.placeholder)
            }
        }
    }

    /// Render a type icon; normalized like a logo, because Macaw does not pass the root `fill="none"` on to the paths.
    private func renderSVGIcon(svg: String) -> some View {
        Group {
            if let svgNode = renderSVGNode(Data(svg.utf8)) {
                SVGImageView(node: svgNode)
                    .frame(width: 32, height: 32)
                    .clipShape(RoundedRectangle(cornerRadius: 4))
            } else {
                // Fallback if SVG can't be parsed - simple colored rectangle
                RoundedRectangle(cornerRadius: 4)
                    .fill(Color.gray.opacity(0.3))
                    .frame(width: 32, height: 32)
            }
        }
    }

    /// Render logo from binary data
    private func renderLogo(logoData: Data) -> some View {
        Group {
            let mimeType = detectMimeType(logoData)
            if mimeType == "image/svg+xml",
               let svgNode = renderSVGNode(logoData) {
                SVGImageView(node: svgNode)
                    .frame(width: 32, height: 32)
                    .clipShape(RoundedRectangle(cornerRadius: 4))
            } else if let image = UIImage(data: logoData) {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: 32, height: 32)
                    .clipShape(RoundedRectangle(cornerRadius: 4))
            } else {
                // Logo data couldn't be decoded, use centralized placeholder
                renderPlaceholder()
            }
        }
    }

    /// Render fallback placeholder using centralized SVG icon
    private func renderPlaceholder() -> some View {
        renderSVGIcon(svg: ItemTypeIcons.placeholder)
    }
}

#Preview {
    ItemLogoView(logoData: nil, itemType: ItemType.alias)
}
