import Cocoa

class CommandTextView: NSTextView {
    var onSubmit: (() -> Void)?

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if event.modifierFlags.contains(.command), let chars = event.charactersIgnoringModifiers?.lowercased() {
            switch chars {
            case "v": paste(nil); return true
            case "c": copy(nil); return true
            case "x": cut(nil); return true
            case "a": selectAll(nil); return true
            case "z":
                if event.modifierFlags.contains(.shift) {
                    undoManager?.redo()
                } else {
                    undoManager?.undo()
                }
                return true
            default: break
            }
        }
        return super.performKeyEquivalent(with: event)
    }

    override func keyDown(with event: NSEvent) {
        // Plain Return / Enter submits; Shift+Return inserts newline
        if (event.keyCode == 36 || event.keyCode == 76) && !event.modifierFlags.contains(.shift) {
            onSubmit?()
            return
        }
        super.keyDown(with: event)
    }
}

class DragHandleView: NSView {
    var onDragDeltaY: ((CGFloat) -> Void)?
    private var lastY: CGFloat = 0

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: .resizeUpDown)
    }

    override func mouseDown(with event: NSEvent) {
        lastY = NSEvent.mouseLocation.y
    }

    override func mouseDragged(with event: NSEvent) {
        let currentY = NSEvent.mouseLocation.y
        let delta = lastY - currentY // dragging down = positive delta
        lastY = currentY
        onDragDeltaY?(delta)
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        NSColor.separatorColor.setFill()
        let barW: CGFloat = 36
        let barH: CGFloat = 3
        let rect = NSRect(x: (bounds.width - barW) / 2, y: (bounds.height - barH) / 2, width: barW, height: barH)
        NSBezierPath(roundedRect: rect, xRadius: 1.5, yRadius: 1.5).fill()
    }
}

class PopoverViewController: NSViewController {
    private let inputScroll = NSScrollView()
    private let inputView = CommandTextView()
    private let dragHandle = DragHandleView()
    private let runButton = NSButton(title: "Run ↵", target: nil, action: nil)
    private let stopButton = NSButton(title: "Stop", target: nil, action: nil)
    private let copyButton = NSButton(title: "Copy Output", target: nil, action: nil)
    private let clearButton = NSButton(title: "Clear", target: nil, action: nil)
    private let quitButton = NSButton(title: "Quit", target: nil, action: nil)
    private let statusLabel = NSTextField(labelWithString: "Paste a command and press Enter")
    private let outputScroll = NSScrollView()
    private let outputView = NSTextView()

    private var inputHeightConstraint: NSLayoutConstraint!
    private var runningProcess: Process?
    private var outputBuffer = ""
    var onRunningStateChanged: ((Bool) -> Void)?

    override func loadView() {
        view = NSView(frame: NSRect(x: 0, y: 0, width: 500, height: 390))
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        setupUI()
    }

    func focusInput() {
        view.window?.makeFirstResponder(inputView)
    }

    private func setupUI() {
        // Command Input
        inputView.isRichText = false
        inputView.isAutomaticQuoteSubstitutionEnabled = false
        inputView.isAutomaticDashSubstitutionEnabled = false
        inputView.isAutomaticTextReplacementEnabled = false
        inputView.font = NSFont.monospacedSystemFont(ofSize: 12.5, weight: .regular)
        inputView.textContainerInset = NSSize(width: 6, height: 6)
        inputView.isVerticallyResizable = true
        inputView.isHorizontallyResizable = false
        inputView.autoresizingMask = [.width]
        inputView.onSubmit = { [weak self] in self?.runCommand() }

        inputScroll.documentView = inputView
        inputScroll.hasVerticalScroller = true
        inputScroll.borderType = .bezelBorder
        inputScroll.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(inputScroll)

        // Drag-down resizer handle
        dragHandle.translatesAutoresizingMaskIntoConstraints = false
        dragHandle.toolTip = "Drag down to expand command box"
        dragHandle.onDragDeltaY = { [weak self] delta in
            guard let self = self else { return }
            let nextH = max(44, min(220, self.inputHeightConstraint.constant + delta))
            self.inputHeightConstraint.constant = nextH
        }
        view.addSubview(dragHandle)

        // Buttons row
        runButton.bezelStyle = .rounded
        runButton.keyEquivalent = ""
        runButton.target = self
        runButton.action = #selector(runClicked)

        stopButton.bezelStyle = .rounded
        stopButton.isEnabled = false
        stopButton.target = self
        stopButton.action = #selector(stopClicked)

        copyButton.bezelStyle = .rounded
        copyButton.target = self
        copyButton.action = #selector(copyClicked)

        clearButton.bezelStyle = .rounded
        clearButton.target = self
        clearButton.action = #selector(clearClicked)

        quitButton.bezelStyle = .rounded
        quitButton.target = self
        quitButton.action = #selector(quitClicked)

        let btnStack = NSStackView(views: [runButton, stopButton, copyButton, clearButton, NSView(), quitButton])
        btnStack.orientation = .horizontal
        btnStack.spacing = 6
        btnStack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(btnStack)

        // Status label
        statusLabel.font = NSFont.systemFont(ofSize: 11.5, weight: .medium)
        statusLabel.textColor = .secondaryLabelColor
        statusLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(statusLabel)

        // Output view
        outputView.isEditable = false
        outputView.isRichText = false
        outputView.font = NSFont.monospacedSystemFont(ofSize: 11.5, weight: .regular)
        outputView.backgroundColor = NSColor(calibratedWhite: 0.10, alpha: 1.0)
        outputView.textColor = NSColor(calibratedRed: 0.88, green: 0.94, blue: 0.88, alpha: 1.0)
        outputView.textContainerInset = NSSize(width: 6, height: 6)
        outputView.isVerticallyResizable = true
        outputView.isHorizontallyResizable = false
        outputView.autoresizingMask = [.width]

        outputScroll.documentView = outputView
        outputScroll.hasVerticalScroller = true
        outputScroll.borderType = .bezelBorder
        outputScroll.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(outputScroll)

        inputHeightConstraint = inputScroll.heightAnchor.constraint(equalToConstant: 56)

        NSLayoutConstraint.activate([
            inputScroll.topAnchor.constraint(equalTo: view.topAnchor, constant: 12),
            inputScroll.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            inputScroll.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            inputHeightConstraint,

            dragHandle.topAnchor.constraint(equalTo: inputScroll.bottomAnchor, constant: 2),
            dragHandle.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            dragHandle.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            dragHandle.heightAnchor.constraint(equalToConstant: 12),

            btnStack.topAnchor.constraint(equalTo: dragHandle.bottomAnchor, constant: 4),
            btnStack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            btnStack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),

            statusLabel.topAnchor.constraint(equalTo: btnStack.bottomAnchor, constant: 6),
            statusLabel.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 14),
            statusLabel.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -14),

            outputScroll.topAnchor.constraint(equalTo: statusLabel.bottomAnchor, constant: 6),
            outputScroll.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            outputScroll.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            outputScroll.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -12),
        ])
    }

    @objc private func runClicked() { runCommand() }
    @objc private func stopClicked() { stopCommand() }
    @objc private func copyClicked() { copyOutputToClipboard(manual: true) }
    @objc private func clearClicked() {
        inputView.string = ""
        outputBuffer = ""
        outputView.string = ""
        statusLabel.stringValue = "Cleared — paste a command and press Enter"
        statusLabel.textColor = .secondaryLabelColor
        focusInput()
    }
    @objc private func quitClicked() {
        stopCommand()
        NSApp.terminate(nil)
    }

    private func runCommand() {
        let cmd = inputView.string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cmd.isEmpty else { return }

        if runningProcess != nil {
            stopCommand()
        }

        outputBuffer = ""
        outputView.string = ""
        statusLabel.stringValue = "Running… (click Stop anytime for continuous commands)"
        statusLabel.textColor = .systemBlue
        runButton.isEnabled = false
        stopButton.isEnabled = true
        onRunningStateChanged?(true)

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/zsh")
        process.arguments = ["-lc", cmd]

        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        runningProcess = process

        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty, let chunk = String(data: data, encoding: .utf8) else { return }
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.outputBuffer += chunk
                self.outputView.string = self.outputBuffer
                self.outputView.scrollToEndOfDocument(nil)
            }
        }

        process.terminationHandler = { [weak self] proc in
            pipe.fileHandleForReading.readabilityHandler = nil
            let remaining = pipe.fileHandleForReading.readDataToEndOfFile()
            let tail = String(data: remaining, encoding: .utf8) ?? ""
            DispatchQueue.main.async {
                guard let self = self else { return }
                if !tail.isEmpty {
                    self.outputBuffer += tail
                    self.outputView.string = self.outputBuffer
                    self.outputView.scrollToEndOfDocument(nil)
                }
                self.runningProcess = nil
                self.runButton.isEnabled = true
                self.stopButton.isEnabled = false
                self.onRunningStateChanged?(false)
                self.copyOutputToClipboard(manual: false, exitCode: proc.terminationStatus)
            }
        }

        do {
            try process.run()
        } catch {
            runningProcess = nil
            runButton.isEnabled = true
            stopButton.isEnabled = false
            onRunningStateChanged?(false)
            statusLabel.stringValue = "Launch error: \(error.localizedDescription)"
            statusLabel.textColor = .systemRed
        }
    }

    private func stopCommand() {
        guard let proc = runningProcess else { return }
        if proc.isRunning {
            proc.terminate()
        }
        statusLabel.stringValue = "Stopped — output copied to clipboard ✓"
        statusLabel.textColor = .systemOrange
    }

    private func copyOutputToClipboard(manual: Bool, exitCode: Int32 = 0) {
        let text = outputBuffer.trimmingCharacters(in: .whitespacesAndNewlines)
        let toCopy = text.isEmpty ? "(Command finished with exit code \(exitCode) and no text output)" : outputBuffer
        let pb = NSPasteboard.general
        pb.clearContents()
        pb.setString(toCopy, forType: .string)

        if manual {
            statusLabel.stringValue = "Output copied to clipboard ✓ (Cmd+V to paste)"
            statusLabel.textColor = .systemGreen
        } else if exitCode == 0 {
            statusLabel.stringValue = "Done (exit 0) — Copied to clipboard ✓"
            statusLabel.textColor = .systemGreen
        } else {
            statusLabel.stringValue = "Finished (exit \(exitCode)) — Output copied to clipboard ✓"
            statusLabel.textColor = .systemOrange
        }
    }
}

class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private let popover = NSPopover()
    private let contentVC = PopoverViewController()

    func applicationDidFinishLaunching(_ notification: Notification) {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        updateStatusIcon(running: false)
        if let button = statusItem.button {
            button.action = #selector(togglePopover(_:))
            button.target = self
        }

        popover.contentSize = NSSize(width: 500, height: 390)
        popover.behavior = .transient
        popover.contentViewController = contentVC

        contentVC.onRunningStateChanged = { [weak self] running in
            self?.updateStatusIcon(running: running)
        }
    }

    private func updateStatusIcon(running: Bool) {
        guard let button = statusItem.button else { return }
        button.title = running ? "● >_" : ">_"
        button.font = NSFont.monospacedSystemFont(ofSize: 13, weight: .bold)
    }

    @objc private func togglePopover(_ sender: Any?) {
        guard let button = statusItem.button else { return }
        if popover.isShown {
            popover.performClose(sender)
        } else {
            NSApp.activate(ignoringOtherApps: true)
            popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
            contentVC.focusInput()
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
