//go:build !windows

package main

import (
	"os/exec"
	"runtime"
)

func showError(msg string) {
	if runtime.GOOS == "darwin" {
		exec.Command("/usr/bin/osascript", "-e", `on run argv
     display alert "OVO 视频标注台" message (item 1 of argv)
   end run`, msg).Run()
	} else {
		exec.Command("zenity", "--error", "--title=OVO", "--text="+msg).Run()
	}
}

func prepareCLI(cmd *exec.Cmd) {}
