# AzureEpoch

[简体中文](README.zh-CN.md) · [Windows x64 and source](https://github.com/Mituazz/AzureEpoch/releases/tag/v0.1.0) · [Build guide](AZUREEPOCH.md) · [Core team](docs/core-team.md)

AzureEpoch is a local desktop prototype for multi-agent work. A reviewer can return a specific version to its author, ask for human input or let the workflow continue. The project keeps the evidence, earlier versions and resource records on your computer.

## Try it offline

1. Download **AzureEpoch-0.1.0-win-x64.zip** from the [first release](https://github.com/Mituazz/AzureEpoch/releases/tag/v0.1.0). Check the archive against **SHA256SUMS.txt**. The Windows build is unsigned.
2. Extract the entire archive to a writable folder. Start **AzureEpoch.exe**.
3. Open the feedback workspace and run the offline example (运行离线示例). Compare the two attempts in the artifact library (成果库). This example uses simulated responses.

The desktop prototype supports one feedback edge per workflow. Model tools may use paid quota and access local files. Resource reservations track intended spend locally. They cannot enforce a provider's billing limit. The first release has not been tested end to end with live providers.

## Maintain the project

The [v0.1.0 tag](https://github.com/Mituazz/AzureEpoch/tree/v0.1.0) preserves the first release. The main branch adds a [seven-role maintenance project](docs/core-team.md) and an offline check. These are separate from the portable build. The inherited AgentFlow packaging workflow requires a manual start and cannot publish AzureEpoch releases.

This is an independent modification of [AgentFlow v0.2.0](https://github.com/v1xerunt/AgentFlow/tree/v0.2.0). See the [original guide at the first tag](https://github.com/Mituazz/AzureEpoch/blob/v0.1.0/README.md) for upstream features. Follow the AzureEpoch release and build links above for this fork.

## License

GNU AGPL version 3 only. Copyright © 2026 AgentFlow contributors for the upstream work. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md).
