"""What the Windows window keeps from one launch to the next, and where."""

from pathlib import Path

from owstudio.cli import window_folder


def test_kept_beside_the_program_data(tmp_path: Path) -> None:
    folder = window_folder({"LOCALAPPDATA": str(tmp_path)})
    assert folder == tmp_path / "OffshoreWindStudio" / "window"
    assert folder.is_dir()
    assert window_folder({"LOCALAPPDATA": str(tmp_path)}) == folder


def test_nothing_kept_where_it_cannot_be_written(tmp_path: Path) -> None:
    assert window_folder({}) is None
    (tmp_path / "OffshoreWindStudio").write_text("a file in the way")
    assert window_folder({"LOCALAPPDATA": str(tmp_path)}) is None
